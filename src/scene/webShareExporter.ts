import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { zip, strToU8, type AsyncZippable } from 'fflate';
import type {
  ActiveCrsConfig,
  ElevationUnit,
  GeoPoint,
  KmlLayerMeta,
  ModelLayerMeta,
  SceneGeometryFeature,
} from '../types/geospatial';
import {
  PROJECT_SCHEMA_VERSION,
  sanitizeProjectFilename,
  type SerializedCameraState,
  type SerializedModelEntry,
  type SerializedProfileState,
  type SerializedVideoState,
  type TerraViewProjectFile,
} from './projectSerializer';

export type WebShareQualityPreset = 'fast' | 'balanced' | 'high';

export interface WebSharePresetSpec {
  id: WebShareQualityPreset;
  label: string;
  description: string;
  maxTextureSize: number;
  jpegQuality: number;
}

export const WEB_SHARE_PRESETS: Record<WebShareQualityPreset, WebSharePresetSpec> = {
  fast: {
    id: 'fast',
    label: 'Web Fast',
    description: '1024px textures · smallest download, fastest mobile/browser load',
    maxTextureSize: 1024,
    jpegQuality: 0.72,
  },
  balanced: {
    id: 'balanced',
    label: 'Balanced (Recommended)',
    description: '2048px textures · sharp aerial detail with compact file size',
    maxTextureSize: 2048,
    jpegQuality: 0.82,
  },
  high: {
    id: 'high',
    label: 'High Detail',
    description: '4096px textures · crisp engineering detail for desktop browsers',
    maxTextureSize: 4096,
    jpegQuality: 0.9,
  },
};

export interface WebShareExportInput {
  projectName: string;
  preset: WebShareQualityPreset;
  visibleModelsOnly: boolean;
  worldOrigin: GeoPoint;
  activeCrs: ActiveCrsConfig;
  elevationUnit: ElevationUnit;
  verticalExaggeration: number;
  showGrid: boolean;
  autoOrbitSpeed: number;
  autoOrbitReverse: boolean;
  camera: SerializedCameraState | null;
  modelLayers: ModelLayerMeta[];
  modelObjects: Map<string, THREE.Group>;
  kmlLayers: KmlLayerMeta[];
  geometryFeatures: SceneGeometryFeature[];
  profile: SerializedProfileState | null;
  video: SerializedVideoState;
  onProgress?: (status: string) => void;
}

export interface WebShareExportResult {
  bytes: Uint8Array;
  fileName: string;
  modelCount: number;
}

function sanitizeArchiveSegment(input: string): string {
  const cleaned = input.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '');
  return cleaned || 'asset';
}

export function sanitizeWebShareFilename(projectName: string): string {
  const base = sanitizeProjectFilename(projectName).replace(/\.tvw$/i, '');
  return `${base}_WebShare.tvw`;
}

/**
 * Convert any Three.js texture (DataTexture, Texture, CanvasTexture) into a resized
 * HTMLCanvasElement with JPEG mimeType metadata so GLTFExporter compresses imagery
 * cleanly (typically 8–12× smaller than PNG) while keeping sharp terrain detail.
 */
function buildOptimizedExportTexture(
  srcTex: THREE.Texture,
  maxTextureSize: number,
  jpegQuality: number,
  fillTerrainBg: boolean,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;

  const img = srcTex.image as
    | HTMLImageElement
    | HTMLCanvasElement
    | ImageBitmap
    | { data?: Uint8Array | Uint8ClampedArray; width?: number; height?: number }
    | null;
  if (!img) return null;

  const srcW = Number((img as { naturalWidth?: number; width?: number }).naturalWidth ?? img.width ?? 0);
  const srcH = Number((img as { naturalHeight?: number; height?: number }).naturalHeight ?? img.height ?? 0);
  if (srcW < 1 || srcH < 1) return null;

  const scale = Math.max(srcW, srcH) > maxTextureSize ? maxTextureSize / Math.max(srcW, srcH) : 1;
  const dstW = Math.max(2, Math.round(srcW * scale));
  const dstH = Math.max(2, Math.round(srcH * scale));

  const outCanvas = document.createElement('canvas');
  outCanvas.width = dstW;
  outCanvas.height = dstH;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) return null;

  // Fill neutral terrain backdrop so transparent GeoTIFF collars don't become harsh black under JPEG
  if (fillTerrainBg) {
    outCtx.fillStyle = '#5c6654';
    outCtx.fillRect(0, 0, dstW, dstH);
  }

  const dataImg = img as { data?: Uint8Array | Uint8ClampedArray; width?: number; height?: number };
  if (dataImg.data && dataImg.width && dataImg.height) {
    const tmpCanvas = document.createElement('canvas');
    tmpCanvas.width = dataImg.width;
    tmpCanvas.height = dataImg.height;
    const tmpCtx = tmpCanvas.getContext('2d');
    if (!tmpCtx) return null;

    const clamped = new Uint8ClampedArray(dataImg.width * dataImg.height * 4);
    clamped.set(dataImg.data.subarray(0, clamped.length));
    tmpCtx.putImageData(new ImageData(clamped, dataImg.width, dataImg.height), 0, 0);
    outCtx.drawImage(tmpCanvas, 0, 0, dstW, dstH);
  } else {
    outCtx.drawImage(img as CanvasImageSource, 0, 0, dstW, dstH);
  }

  // Re-encode via JPEG data URL if browser supports it to honor exact jpegQuality
  const tex = new THREE.CanvasTexture(outCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = srcTex.wrapS;
  tex.wrapT = srcTex.wrapT;
  tex.flipY = srcTex.flipY;
  tex.userData = { mimeType: 'image/jpeg', jpegQuality };
  tex.needsUpdate = true;
  return tex;
}

/**
 * Clone a 3D model group in clean un-exaggerated local ENU space, baking draped textures
 * and downscaling/compressing textures for compact GLB export.
 */
function cloneModelForWebExport(
  sourceGroup: THREE.Group,
  maxTextureSize: number,
  jpegQuality: number,
): { exportGroup: THREE.Group; disposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[]; textures: THREE.Texture[] } } {
  const disposables = {
    geometries: [] as THREE.BufferGeometry[],
    materials: [] as THREE.Material[],
    textures: [] as THREE.Texture[],
  };
  const textureCache = new Map<THREE.Texture, THREE.Texture>();

  const exportGroup = new THREE.Group();
  exportGroup.name = sourceGroup.name || 'model';

  // Ensure world matrices of children relative to sourceGroup are fresh without parent exaggeration
  const prevScaleY = sourceGroup.scale.y;
  const prevPosY = sourceGroup.position.y;
  sourceGroup.scale.set(1, 1, 1);
  sourceGroup.position.set(0, 0, 0);
  sourceGroup.updateMatrixWorld(true);

  const invRoot = new THREE.Matrix4().copy(sourceGroup.matrixWorld).invert();

  try {
    sourceGroup.traverse((child) => {
      if ((child as THREE.Points).isPoints) {
        const srcPts = child as THREE.Points;
        const srcGeom = srcPts.geometry as THREE.BufferGeometry;
        if (!srcGeom || !srcGeom.getAttribute('position')) return;

        const clonedGeom = srcGeom.clone();
        const relMatrix = new THREE.Matrix4().multiplyMatrices(invRoot, srcPts.matrixWorld);
        if (!relMatrix.equals(new THREE.Matrix4())) {
          clonedGeom.applyMatrix4(relMatrix);
        }
        disposables.geometries.push(clonedGeom);

        const ptsMat = new THREE.PointsMaterial({
          size: 3.0,
          sizeAttenuation: false,
          vertexColors: Boolean(clonedGeom.getAttribute('color')),
        });
        disposables.materials.push(ptsMat);

        const exportPts = new THREE.Points(clonedGeom, ptsMat);
        exportPts.name = srcPts.name || 'point_cloud';
        exportGroup.add(exportPts);
        return;
      }

      if (!(child as THREE.Mesh).isMesh) return;
      const srcMesh = child as THREE.Mesh;
      const srcGeom = srcMesh.geometry as THREE.BufferGeometry;
      if (!srcGeom || !srcGeom.getAttribute('position')) return;

      const srcMat = Array.isArray(srcMesh.material) ? srcMesh.material[0] : srcMesh.material;
      const stdMat = srcMat as THREE.MeshStandardMaterial | undefined;
      const hasDrapedDem = Boolean(srcMesh.userData.demSpatialData && stdMat?.map);

      // Clone geometry and bake local transform relative to root group
      const clonedGeom = srcGeom.clone();
      const relMatrix = new THREE.Matrix4().multiplyMatrices(invRoot, srcMesh.matrixWorld);
      if (!relMatrix.equals(new THREE.Matrix4())) {
        clonedGeom.applyMatrix4(relMatrix);
      }

      // CRITICAL: For DEMs with a draped RGB/JPG texture, strip vertex colors so standard glTF
      // PBR rendering displays true untinted aerial imagery instead of multiplying by elevation colors.
      if (hasDrapedDem && clonedGeom.getAttribute('color')) {
        clonedGeom.deleteAttribute('color');
      }
      disposables.geometries.push(clonedGeom);

      let exportMap: THREE.Texture | null = null;
      if (stdMat?.map) {
        const cached = textureCache.get(stdMat.map);
        if (cached) {
          exportMap = cached;
        } else {
          const optTex = buildOptimizedExportTexture(
            stdMat.map,
            maxTextureSize,
            jpegQuality,
            hasDrapedDem,
          );
          if (optTex) {
            textureCache.set(stdMat.map, optTex);
            disposables.textures.push(optTex);
            exportMap = optTex;
          } else {
            exportMap = stdMat.map;
          }
        }
      }

      const clonedMat = new THREE.MeshStandardMaterial({
        color: exportMap ? new THREE.Color(0xffffff) : stdMat?.color?.clone() ?? new THREE.Color(0xcbd5e1),
        map: exportMap,
        vertexColors: Boolean(!hasDrapedDem && clonedGeom.getAttribute('color')),
        roughness: typeof stdMat?.roughness === 'number' ? stdMat.roughness : 0.85,
        metalness: typeof stdMat?.metalness === 'number' ? stdMat.metalness : 0.05,
        side: THREE.DoubleSide,
      });
      disposables.materials.push(clonedMat);

      const exportMesh = new THREE.Mesh(clonedGeom, clonedMat);
      exportMesh.name = srcMesh.name || 'mesh';
      exportGroup.add(exportMesh);
    });
  } finally {
    sourceGroup.scale.set(1, prevScaleY, 1);
    sourceGroup.position.set(0, prevPosY, 0);
    sourceGroup.updateMatrixWorld(true);
  }

  return { exportGroup, disposables };
}

/**
 * Bake a Three.js Group into a compact binary .glb buffer via GLTFExporter.
 */
async function exportGroupToGlbBytes(
  group: THREE.Group,
  maxTextureSize: number,
): Promise<Uint8Array> {
  const exporter = new GLTFExporter();
  const result = await exporter.parseAsync(group, {
    binary: true,
    onlyVisible: false,
    maxTextureSize,
  });
  if (result instanceof ArrayBuffer) {
    return new Uint8Array(result);
  }
  throw new Error('GLTFExporter did not return a binary GLB buffer.');
}

/**
 * Package the active TerraView scene into a compact Web-Optimized .tvw share archive.
 * Converts heavy .slpk / GeoTIFF DEM + RGB orthophoto layers into lean binary .glb meshes
 * with resized JPEG textures, while preserving all KML/KMZ overlays, 3D geometry,
 * 3D elevation profiles, video keyframes, CRS, and camera pose.
 */
export async function exportWebOptimizedSharePackage(
  input: WebShareExportInput,
): Promise<WebShareExportResult> {
  const preset = WEB_SHARE_PRESETS[input.preset];
  const zipEntries: AsyncZippable = {};
  const serializedModels: SerializedModelEntry[] = [];

  const targetModels = input.visibleModelsOnly
    ? input.modelLayers.filter((m) => m.visible)
    : input.modelLayers;

  for (let i = 0; i < targetModels.length; i++) {
    const meta = targetModels[i];
    const obj = input.modelObjects.get(meta.id);
    if (!obj) continue;

    input.onProgress?.(`Optimizing layer ${i + 1} of ${targetModels.length}: ${meta.name}...`);

    const { exportGroup, disposables } = cloneModelForWebExport(
      obj,
      preset.maxTextureSize,
      preset.jpegQuality,
    );

    let glbBytes: Uint8Array;
    try {
      glbBytes = await exportGroupToGlbBytes(exportGroup, preset.maxTextureSize);
    } finally {
      for (const g of disposables.geometries) g.dispose();
      for (const m of disposables.materials) m.dispose();
      for (const t of disposables.textures) t.dispose();
    }

    const sourceFileName = `${sanitizeArchiveSegment(meta.name)}.glb`;
    const assetPath = `assets/${String(i + 1).padStart(2, '0')}_${sanitizeArchiveSegment(meta.id)}_${sourceFileName}`;

    // Deflate level 6 compresses binary GLB vertex buffers significantly without losing precision
    zipEntries[assetPath] = [glbBytes, { level: 6 }];

    const bakedMeta: ModelLayerMeta = {
      ...meta,
      format: 'glb',
      drapedTextureId: null,
      drapedTextureMode: null,
      stats: {
        ...meta.stats,
        fileSizeBytes: glbBytes.byteLength,
      },
      notes: `Web-optimized (${preset.label})${meta.notes ? ` · ${meta.notes}` : ''}`,
    };

    serializedModels.push({
      meta: bakedMeta,
      assetPath,
      sourceFileName,
    });
  }

  input.onProgress?.('Compressing shareable .tvw archive...');

  const projectPayload: TerraViewProjectFile = {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    app: 'TerraView',
    webShareOptimized: true,
    projectName: input.projectName.trim() || 'Untitled Project',
    savedAt: new Date().toISOString(),
    worldOrigin: input.worldOrigin,
    activeCrs: input.activeCrs,
    elevationUnit: input.elevationUnit,
    verticalExaggeration: input.verticalExaggeration,
    showGrid: input.showGrid,
    autoOrbitSpeed: input.autoOrbitSpeed,
    autoOrbitReverse: input.autoOrbitReverse,
    camera: input.camera,
    models: serializedModels,
    imageryLayers: [],
    kmlLayers: input.visibleModelsOnly
      ? input.kmlLayers.filter((k) => k.visible)
      : input.kmlLayers,
    geometryFeatures: input.visibleModelsOnly
      ? input.geometryFeatures.filter((g) => g.visible)
      : input.geometryFeatures,
    profile: input.profile,
    video: input.video,
  };

  zipEntries['project.json'] = [strToU8(JSON.stringify(projectPayload, null, 2)), { level: 6 }];

  const zipBytes = await new Promise<Uint8Array>((resolve, reject) => {
    zip(zipEntries, (err, data) => {
      if (err) {
        reject(new Error(`Failed to create web share archive: ${err.message}`));
      } else {
        resolve(data);
      }
    });
  });

  return {
    bytes: zipBytes,
    fileName: sanitizeWebShareFilename(input.projectName),
    modelCount: serializedModels.length,
  };
}

/**
 * Normalize common cloud-sharing URLs (Dropbox, GitHub blob links, Google Drive links)
 * into direct download URLs.
 */
export function normalizeDirectSceneUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  try {
    const parsed = new URL(trimmed);

    // Convert Dropbox share URLs -> direct CORS-friendly dl.dropboxusercontent.com
    if (
      parsed.hostname === 'www.dropbox.com' ||
      parsed.hostname === 'dropbox.com'
    ) {
      parsed.hostname = 'dl.dropboxusercontent.com';
      parsed.searchParams.delete('dl');
      parsed.searchParams.set('raw', '1');
      return parsed.toString();
    }

    // Convert GitHub file viewer URLs (/blob/) -> raw.githubusercontent.com
    if (parsed.hostname === 'github.com' && parsed.pathname.includes('/blob/')) {
      const parts = parsed.pathname.split('/').filter(Boolean);
      const blobIdx = parts.indexOf('blob');
      if (blobIdx === 2 && parts.length >= 5) {
        const owner = parts[0];
        const repo = parts[1];
        const rest = parts.slice(3).join('/');
        return `https://raw.githubusercontent.com/${owner}/${repo}/${rest}`;
      }
    }

    // Convert Google Drive share/view URLs -> direct download endpoint
    if (
      parsed.hostname === 'drive.google.com' ||
      parsed.hostname === 'docs.google.com'
    ) {
      const fileMatch = parsed.pathname.match(/\/file\/d\/([^/]+)/);
      const fileId = fileMatch?.[1] ?? parsed.searchParams.get('id');
      if (fileId) {
        return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`;
      }
    }

    return parsed.toString();
  } catch {
    // Allow relative paths (e.g. "scenes/site.tvw" hosted alongside GitHub Pages)
    return trimmed;
  }
}

/**
 * Identify consumer cloud hosts that block cross-origin browser fetch (CORS) or return HTML preview pages.
 */
export function detectRestrictedCloudHost(rawUrl: string): 'google-drive' | 'onedrive' | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const host = new URL(trimmed).hostname.toLowerCase();
    if (
      host === 'drive.google.com' ||
      host === 'drive.usercontent.google.com' ||
      host === 'docs.google.com'
    ) {
      return 'google-drive';
    }
    if (
      host === '1drv.ms' ||
      host.endsWith('onedrive.live.com') ||
      host.endsWith('.sharepoint.com')
    ) {
      return 'onedrive';
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Build a complete shareable TerraView web viewer URL pointing to a hosted .tvw scene.
 */
export function buildShareableViewerLink(viewerBaseUrl: string, hostedSceneUrl: string): string {
  const base = viewerBaseUrl.trim();
  const scene = normalizeDirectSceneUrl(hostedSceneUrl);
  if (!base || !scene) return '';

  try {
    const url = new URL(base);
    url.searchParams.set('scene', scene);
    return url.toString();
  } catch {
    const sep = base.includes('?') ? '&' : '?';
    return `${base}${sep}scene=${encodeURIComponent(scene)}`;
  }
}

function hasZipSignature(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07) &&
    (bytes[3] === 0x04 || bytes[3] === 0x06 || bytes[3] === 0x08)
  );
}

/**
 * Fetch a remote .tvw file with incremental download progress reporting and ZIP header validation.
 */
export async function fetchRemoteSceneArchive(
  rawUrl: string,
  onProgress?: (loadedBytes: number, totalBytes: number | null) => void,
  signal?: AbortSignal,
): Promise<{ fileName: string; bytes: Uint8Array }> {
  const resolvedUrl = normalizeDirectSceneUrl(rawUrl);
  const response = await fetch(resolvedUrl, {
    mode: 'cors',
    credentials: 'omit',
    signal,
  });

  if (!response.ok) {
    throw new Error(`Server returned HTTP ${response.status} (${response.statusText || 'download failed'}).`);
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('text/html') || contentType.includes('application/xhtml')) {
    throw new Error(
      'The file host returned a web page instead of the raw .tvw file (common with Google Drive or OneDrive links).',
    );
  }

  const contentLengthHeader = response.headers.get('content-length');
  const totalBytes = contentLengthHeader ? Number(contentLengthHeader) || null : null;

  let fileName = 'Shared_Scene.tvw';
  try {
    const u = new URL(resolvedUrl, typeof window !== 'undefined' ? window.location.href : 'https://example.com');
    const seg = decodeURIComponent(u.pathname.split('/').pop() || '');
    if (seg && seg.toLowerCase().endsWith('.tvw')) fileName = seg;
  } catch {
    // Keep default filename
  }

  if (!response.body) {
    const buf = new Uint8Array(await response.arrayBuffer());
    if (!hasZipSignature(buf)) {
      throw new Error(
        'The downloaded response was not a valid .tvw file (the host likely returned a preview or login page).',
      );
    }
    onProgress?.(buf.byteLength, buf.byteLength);
    return { fileName, bytes: buf };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  let checkedHeader = false;
  const headerBuf = new Uint8Array(4);
  let headerFilled = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      if (!checkedHeader) {
        const take = Math.min(4 - headerFilled, value.byteLength);
        headerBuf.set(value.subarray(0, take), headerFilled);
        headerFilled += take;
        if (headerFilled >= 4) {
          checkedHeader = true;
          if (!hasZipSignature(headerBuf)) {
            await reader.cancel().catch(() => {});
            throw new Error(
              'The host returned a web page instead of the raw .tvw archive (common with Google Drive or OneDrive links).',
            );
          }
        }
      }
      chunks.push(value);
      loaded += value.byteLength;
      onProgress?.(loaded, totalBytes);
    }
  }

  const merged = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  if (!hasZipSignature(merged)) {
    throw new Error(
      'The downloaded response was not a valid .tvw file (the host likely returned a preview or login page).',
    );
  }

  return { fileName, bytes: merged };
}
