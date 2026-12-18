import * as THREE from 'three';
import { fromArrayBuffer } from 'geotiff';
import type { GeoBounds, ImageryTextureMeta, SpatialReferenceInfo } from '../types/geospatial';
import {
  createEmptyBounds,
  createI3sCrsConverter,
  expandBounds,
  getSpatialReferenceInfo,
} from '../geospatial/geoMath';
import type { DemSpatialData } from './demTiffParser';

const MAX_DRAPE_TEX_DIM = 4096;

/**
 * Standard 6-parameter ESRI World File affine transform:
 *   X = a * col + b * row + c
 *   Y = d * col + e * row + f
 * where (col=0, row=0) is the center of the upper-left pixel.
 */
export interface WorldFileTransform {
  a: number; // Pixel width in X map units
  d: number; // Rotation about Y-axis
  b: number; // Rotation about X-axis
  e: number; // Pixel height in Y map units (typically negative)
  c: number; // X coordinate of center of upper-left pixel
  f: number; // Y coordinate of center of upper-left pixel
}

export interface ParsedImageryAsset {
  meta: ImageryTextureMeta;
  texture: THREE.Texture;
  width: number;
  height: number;
  affine: WorldFileTransform | null;
  wkid?: number;
  wkt?: string;
  isGeographicGuess: boolean;
}

export interface DrapeResult {
  mode: 'georeferenced' | 'stretched' | null;
  coveragePercent: number;
}

/**
 * Parse a 6-line ESRI world file (.jgw, .jpgw, .tfw, .tifw, .wld).
 */
export function parseWorldFileText(text: string): WorldFileTransform | null {
  const nums = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .slice(0, 6)
    .map((line) => Number(line));

  if (nums.length < 6 || nums.some((n) => !Number.isFinite(n))) {
    return null;
  }

  const [a, d, b, e, c, f] = nums;
  const det = a * e - b * d;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-24) {
    return null;
  }

  return { a, d, b, e, c, f };
}

/**
 * Heuristic check for whether a world file's coordinates are in geographic degrees (WGS84/NAD83)
 * versus projected Easting/Northing (meters or US Survey Feet).
 */
export function isAffineGeographicDegrees(affine: WorldFileTransform, width: number, height: number): boolean {
  const corners = getAffineCorners(affine, width, height);
  const allValidDeg = corners.every(
    ([x, y]) => Math.abs(x) <= 180.5 && Math.abs(y) <= 90.5,
  );
  const pixelScaleSmall = Math.hypot(affine.a, affine.d) < 1 && Math.hypot(affine.b, affine.e) < 1;
  return allValidDeg && pixelScaleSmall;
}

function getAffineCorners(
  affine: WorldFileTransform,
  width: number,
  height: number,
): [number, number][] {
  // Pixel outer edges span col in [-0.5, width - 0.5], row in [-0.5, height - 0.5]
  const pts: [number, number][] = [
    [-0.5, -0.5],
    [width - 0.5, -0.5],
    [-0.5, height - 0.5],
    [width - 0.5, height - 0.5],
  ];
  return pts.map(([col, row]) => [
    affine.a * col + affine.b * row + affine.c,
    affine.d * col + affine.e * row + affine.f,
  ]);
}

function mapPointToUv(
  x: number,
  y: number,
  affine: WorldFileTransform,
  det: number,
  width: number,
  height: number,
): [number, number] {
  const dx = x - affine.c;
  const dy = y - affine.f;
  const col = (affine.e * dx - affine.b * dy) / det;
  const row = (-affine.d * dx + affine.a * dy) / det;
  let u = (col + 0.5) / width;
  let v = 1 - (row + 0.5) / height;
  // Snap tiny IEEE-754 boundary rounding errors on identically-aligned DEM + ortho edges
  if (u < 0 && u > -1e-4) u = 0;
  else if (u > 1 && u < 1 + 1e-4) u = 1;
  if (v < 0 && v > -1e-4) v = 0;
  else if (v > 1 && v < 1 + 1e-4) v = 1;
  return [u, v];
}

function computeImageryBounds(
  affine: WorldFileTransform | null,
  width: number,
  height: number,
  wkid?: number,
  wkt?: string,
  isGeographicGuess?: boolean,
): { bounds?: GeoBounds; spatialRef: SpatialReferenceInfo } {
  const resolvedWkid = wkid ?? (isGeographicGuess ? 4326 : undefined);
  if (!affine) {
    return {
      spatialRef: { wkid: 0, name: 'Unreferenced Image (Stretch to DEM)' },
    };
  }

  if (resolvedWkid || wkt) {
    const crs = createI3sCrsConverter({ wkid: resolvedWkid, wkt });
    if (!crs.isLocalCartesian) {
      const bounds = createEmptyBounds();
      const corners = getAffineCorners(affine, width, height);
      let valid = true;
      for (const [cx, cy] of corners) {
        const geo = crs.toWgs84(cx, cy, 0);
        if (
          !Number.isFinite(geo.lat) ||
          !Number.isFinite(geo.lon) ||
          Math.abs(geo.lat) > 90 ||
          Math.abs(geo.lon) > 180
        ) {
          valid = false;
          break;
        }
        expandBounds(bounds, geo);
      }
      if (valid && Number.isFinite(bounds.minLat)) {
        return { bounds, spatialRef: crs.info };
      }
    }
    return { spatialRef: crs.info };
  }

  return {
    spatialRef: { wkid: 0, name: 'World File Coordinates (Matches DEM CRS)' },
  };
}

function configureColorTexture(texture: THREE.Texture): void {
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
}

/**
 * Decode an RGB / RGBA GeoTIFF orthophoto into a Three.js sRGB texture with full GeoKey / world-file georeferencing.
 */
export async function parseRgbTiffImagery(
  fileName: string,
  bytes: Uint8Array,
  worldFileText?: string,
  worldFileName?: string,
  prjText?: string,
): Promise<ParsedImageryAsset> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);

  const tiff = await fromArrayBuffer(copy.buffer);
  const image = await tiff.getImage();

  const srcWidth = image.getWidth();
  const srcHeight = image.getHeight();
  if (srcWidth < 2 || srcHeight < 2) {
    throw new Error('RGB TIFF image must be at least 2×2 pixels.');
  }

  const maxDim = Math.max(srcWidth, srcHeight);
  const scale = maxDim > MAX_DRAPE_TEX_DIM ? MAX_DRAPE_TEX_DIM / maxDim : 1;
  const texW = Math.max(2, Math.round(srcWidth * scale));
  const texH = Math.max(2, Math.round(srcHeight * scale));

  const samplesPerPixel = image.getSamplesPerPixel();
  const bitsRaw = image.getBitsPerSample() as unknown;
  const firstBits = Array.isArray(bitsRaw) ? Number(bitsRaw[0] ?? 8) : Number(bitsRaw ?? 8);
  const maxSampleVal = firstBits > 8 ? 65535 : 255;
  const noDataVal = image.getGDALNoData();

  // Decode into RGBA Uint8Array (works in both browser WebGL and Node tests)
  const rgba = new Uint8Array(texW * texH * 4);
  let decodedOk = false;

  try {
    const rgbRaw = await image.readRGB({
      width: texW,
      height: texH,
      interleave: true,
      enableAlpha: samplesPerPixel >= 4,
    });

    const pixelCount = texW * texH;
    const channels = Math.round(rgbRaw.length / pixelCount);
    const scaleFactor = maxSampleVal > 255 ? 255 / maxSampleVal : 1;

    if (channels >= 3) {
      for (let i = 0; i < pixelCount; i++) {
        const srcOff = i * channels;
        const dstOff = i * 4;
        const r = Math.max(0, Math.min(255, Math.round(Number(rgbRaw[srcOff]) * scaleFactor)));
        const g = Math.max(0, Math.min(255, Math.round(Number(rgbRaw[srcOff + 1]) * scaleFactor)));
        const b = Math.max(0, Math.min(255, Math.round(Number(rgbRaw[srcOff + 2]) * scaleFactor)));
        let a =
          channels >= 4
            ? Math.max(0, Math.min(255, Math.round(Number(rgbRaw[srcOff + 3]) * scaleFactor)))
            : 255;

        if (
          noDataVal !== null &&
          Number.isFinite(noDataVal) &&
          Math.abs(Number(rgbRaw[srcOff]) - noDataVal) < 1e-3 &&
          Math.abs(Number(rgbRaw[srcOff + 1]) - noDataVal) < 1e-3 &&
          Math.abs(Number(rgbRaw[srcOff + 2]) - noDataVal) < 1e-3
        ) {
          a = 0;
        }

        rgba[dstOff] = r;
        rgba[dstOff + 1] = g;
        rgba[dstOff + 2] = b;
        rgba[dstOff + 3] = a;
      }
      decodedOk = true;
    }
  } catch {
    decodedOk = false;
  }

  if (!decodedOk) {
    // Fallback direct band read (e.g. unusual multi-band photometric tags)
    const rasters = await image.readRasters({
      width: texW,
      height: texH,
      interleave: false,
    });
    const b0 = rasters[0] as ArrayLike<number> | undefined;
    const b1 = (rasters[1] ?? b0) as ArrayLike<number> | undefined;
    const b2 = (rasters[2] ?? b0) as ArrayLike<number> | undefined;
    const b3 = samplesPerPixel >= 4 ? (rasters[3] as ArrayLike<number> | undefined) : undefined;
    if (!b0 || !b1 || !b2) {
      throw new Error('Could not decode RGB color bands from TIFF image.');
    }
    const scaleFactor = maxSampleVal > 255 ? 255 / maxSampleVal : 1;
    const pixelCount = texW * texH;
    for (let i = 0; i < pixelCount; i++) {
      const dstOff = i * 4;
      const r = Math.max(0, Math.min(255, Math.round(Number(b0[i]) * scaleFactor)));
      const g = Math.max(0, Math.min(255, Math.round(Number(b1[i]) * scaleFactor)));
      const b = Math.max(0, Math.min(255, Math.round(Number(b2[i]) * scaleFactor)));
      const a = b3 ? Math.max(0, Math.min(255, Math.round(Number(b3[i]) * scaleFactor))) : 255;
      rgba[dstOff] = r;
      rgba[dstOff + 1] = g;
      rgba[dstOff + 2] = b;
      rgba[dstOff + 3] = a;
    }
  }

  const texture = new THREE.DataTexture(rgba, texW, texH, THREE.RGBAFormat);
  // GeoTIFF row 0 is North (top of image); flipY = true maps V=1 to row 0 and V=0 to bottom row
  texture.flipY = true;
  configureColorTexture(texture);

  // Extract georeferencing affine transform (ModelTransformation -> BBox/Tiepoint -> companion .tfw/.wld)
  const geoKeys = (image.getGeoKeys() as Record<string, unknown> | null) ?? {};
  const fileDir = image.fileDirectory as unknown as Record<string, unknown>;
  let affine: WorldFileTransform | null = null;
  let usedWorldFile = false;

  const modelTransform = fileDir.ModelTransformation as ArrayLike<number> | undefined;
  if (modelTransform && modelTransform.length >= 16) {
    const a = Number(modelTransform[0]);
    const b = Number(modelTransform[1]);
    const cCorner = Number(modelTransform[3]);
    const d = Number(modelTransform[4]);
    const e = Number(modelTransform[5]);
    const fCorner = Number(modelTransform[7]);
    const det = a * e - b * d;
    if (Number.isFinite(det) && Math.abs(det) > 1e-24) {
      // Shift from upper-left pixel corner to upper-left pixel center (+0.5, +0.5)
      affine = {
        a,
        b,
        d,
        e,
        c: cCorner + 0.5 * a + 0.5 * b,
        f: fCorner + 0.5 * d + 0.5 * e,
      };
    }
  }

  if (!affine) {
    try {
      const rawBbox = image.getBoundingBox();
      if (
        Array.isArray(rawBbox) &&
        rawBbox.length === 4 &&
        rawBbox.every((n) => Number.isFinite(n)) &&
        rawBbox[2] > rawBbox[0] &&
        rawBbox[3] > rawBbox[1]
      ) {
        const pxW = (rawBbox[2] - rawBbox[0]) / srcWidth;
        const pxH = -(rawBbox[3] - rawBbox[1]) / srcHeight;
        affine = {
          a: pxW,
          d: 0,
          b: 0,
          e: pxH,
          c: rawBbox[0] + pxW * 0.5,
          f: rawBbox[3] + pxH * 0.5,
        };
      }
    } catch {
      affine = null;
    }
  }

  if (!affine && worldFileText) {
    affine = parseWorldFileText(worldFileText);
    usedWorldFile = Boolean(affine);
  }

  const projectedWkid =
    typeof geoKeys.ProjectedCSTypeGeoKey === 'number' &&
    geoKeys.ProjectedCSTypeGeoKey > 0 &&
    geoKeys.ProjectedCSTypeGeoKey !== 32767
      ? geoKeys.ProjectedCSTypeGeoKey
      : undefined;
  const geographicWkid =
    typeof geoKeys.GeographicTypeGeoKey === 'number' &&
    geoKeys.GeographicTypeGeoKey > 0 &&
    geoKeys.GeographicTypeGeoKey !== 32767
      ? geoKeys.GeographicTypeGeoKey
      : undefined;

  const wkid = projectedWkid ?? geographicWkid;
  const wkt = prjText?.trim() || undefined;
  const isGeographicGuess =
    !wkid && !wkt && affine ? isAffineGeographicDegrees(affine, srcWidth, srcHeight) : false;

  const { bounds, spatialRef } = computeImageryBounds(
    affine,
    srcWidth,
    srcHeight,
    wkid,
    wkt,
    isGeographicGuess,
  );

  const cleanName = fileName.replace(/\.(tiff|tif)$/i, '');
  const notesParts = [`${srcWidth}×${srcHeight} px RGB GeoTIFF`];
  if (affine) {
    notesParts.push(usedWorldFile ? `World file (${worldFileName ?? '.tfw'})` : 'GeoTIFF georeferenced');
  } else {
    notesParts.push('No GeoTIFF spatial reference — will fit to DEM bounds');
  }

  const meta: ImageryTextureMeta = {
    id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: cleanName,
    format: 'tif',
    width: srcWidth,
    height: srcHeight,
    fileSizeBytes: bytes.byteLength,
    hasGeoref: Boolean(affine),
    hasWorldFile: usedWorldFile,
    worldFileName: usedWorldFile ? worldFileName : undefined,
    spatialReference: spatialRef,
    bounds,
    notes: notesParts.join(' · '),
  };

  return {
    meta,
    texture,
    width: srcWidth,
    height: srcHeight,
    affine,
    wkid,
    wkt,
    isGeographicGuess,
  };
}

function decodeBrowserImage(bytes: Uint8Array, mimeType: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to decode JPEG image data.'));
    };
    img.src = url;
  });
}

/**
 * Decode a .jpg / .jpeg image along with an optional associated .jgw / .jpgw / .wld world file
 * (and optional .prj WKT) into a Three.js texture ready to drape onto a DEM.
 */
export async function parseJpgWithWorldFile(
  fileName: string,
  jpgBytes: Uint8Array,
  worldFileText?: string,
  worldFileName?: string,
  prjText?: string,
): Promise<ParsedImageryAsset> {
  const img = await decodeBrowserImage(jpgBytes, 'image/jpeg');
  const srcWidth = img.naturalWidth || img.width;
  const srcHeight = img.naturalHeight || img.height;
  if (srcWidth < 2 || srcHeight < 2) {
    throw new Error('JPEG image must be at least 2×2 pixels.');
  }

  // Downscale huge aerial JPEGs cleanly to stay within safe WebGL texture limits (4096px)
  let texture: THREE.Texture;
  if (Math.max(srcWidth, srcHeight) > MAX_DRAPE_TEX_DIM) {
    const scale = MAX_DRAPE_TEX_DIM / Math.max(srcWidth, srcHeight);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(2, Math.round(srcWidth * scale));
    canvas.height = Math.max(2, Math.round(srcHeight * scale));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      texture = new THREE.CanvasTexture(canvas);
    } else {
      texture = new THREE.Texture(img);
    }
  } else {
    texture = new THREE.Texture(img);
  }
  texture.flipY = true;
  configureColorTexture(texture);

  const affine = worldFileText ? parseWorldFileText(worldFileText) : null;
  const wkt = prjText?.trim() || undefined;
  const isGeographicGuess =
    !wkt && affine ? isAffineGeographicDegrees(affine, srcWidth, srcHeight) : false;

  const { bounds, spatialRef } = computeImageryBounds(
    affine,
    srcWidth,
    srcHeight,
    undefined,
    wkt,
    isGeographicGuess,
  );

  const cleanName = fileName.replace(/\.(jpeg|jpg)$/i, '');
  const notesParts = [`${srcWidth}×${srcHeight} px JPEG`];
  if (affine) {
    notesParts.push(`Georeferenced via ${worldFileName ?? '.jgw'}`);
  } else {
    notesParts.push('No .jgw world file attached — will fit to DEM bounds');
  }

  const meta: ImageryTextureMeta = {
    id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: cleanName,
    format: 'jpg',
    width: srcWidth,
    height: srcHeight,
    fileSizeBytes: jpgBytes.byteLength,
    hasGeoref: Boolean(affine),
    hasWorldFile: Boolean(affine),
    worldFileName: affine ? worldFileName : undefined,
    spatialReference: spatialRef,
    bounds,
    notes: notesParts.join(' · '),
  };

  return {
    meta,
    texture,
    width: srcWidth,
    height: srcHeight,
    affine,
    wkt,
    isGeographicGuess,
  };
}

/**
 * Attach or update a world file (.jgw/.tfw/.wld) on an existing parsed imagery asset
 * (e.g., when a user drops the .jgw file separately after importing the .jpg).
 */
export function attachWorldFileToImagery(
  asset: ParsedImageryAsset,
  worldFileText: string,
  worldFileName: string,
): ParsedImageryAsset | null {
  const affine = parseWorldFileText(worldFileText);
  if (!affine) return null;

  const isGeographicGuess =
    !asset.wkid && !asset.wkt ? isAffineGeographicDegrees(affine, asset.width, asset.height) : false;
  const { bounds, spatialRef } = computeImageryBounds(
    affine,
    asset.width,
    asset.height,
    asset.wkid,
    asset.wkt,
    isGeographicGuess,
  );

  return {
    ...asset,
    affine,
    isGeographicGuess,
    meta: {
      ...asset.meta,
      hasGeoref: true,
      hasWorldFile: true,
      worldFileName,
      spatialReference: spatialRef,
      bounds,
      notes: `${asset.width}×${asset.height} px ${asset.meta.format === 'jpg' ? 'JPEG' : 'RGB GeoTIFF'} · Georeferenced via ${worldFileName}`,
    },
  };
}

function findDemMesh(demGroup: THREE.Group): {
  mesh: THREE.Mesh;
  dem: DemSpatialData;
} | null {
  let found: { mesh: THREE.Mesh; dem: DemSpatialData } | null = null;
  demGroup.traverse((child) => {
    if (found) return;
    if ((child as THREE.Mesh).isMesh) {
      const m = child as THREE.Mesh;
      const dem = m.userData.demSpatialData as DemSpatialData | undefined;
      if (dem) {
        found = { mesh: m, dem };
      }
    }
  });
  return found;
}

/**
 * Compute georeferenced UV coordinates mapping a DEM's vertices onto an imagery asset.
 * Returns null if no georeferenced overlap exists (caller falls back to stretched DEM UVs).
 */
export function computeGeoreferencedDemUvs(
  dem: DemSpatialData,
  imagery: ParsedImageryAsset,
): { uvs: Float32Array; coveragePercent: number } | null {
  if (!imagery.affine) return null;
  const affine = imagery.affine;
  const det = affine.a * affine.e - affine.b * affine.d;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-24) return null;

  const n = dem.vertexCount;
  const tryDirectNative = (): { uvs: Float32Array; coveragePercent: number } | null => {
    if (!dem.nativeCoords) return null;
    const out = new Float32Array(n * 2);
    let inside = 0;
    for (let i = 0; i < n; i++) {
      const gx = dem.nativeCoords[i * 2];
      const gy = dem.nativeCoords[i * 2 + 1];
      const [u, v] = mapPointToUv(gx, gy, affine, det, imagery.width, imagery.height);
      out[i * 2] = u;
      out[i * 2 + 1] = v;
      if (u >= 0 && u <= 1 && v >= 0 && v <= 1) inside++;
    }
    const coveragePercent = (inside / Math.max(1, n)) * 100;
    return coveragePercent >= 0.5 ? { uvs: out, coveragePercent } : null;
  };

  const tryViaWgs84 = (): { uvs: Float32Array; coveragePercent: number } | null => {
    if (!dem.wgs84Coords) return null;
    const resolvedWkid = imagery.wkid ?? (imagery.isGeographicGuess ? 4326 : undefined);
    if (!resolvedWkid && !imagery.wkt) return null;

    const imgCrs = createI3sCrsConverter({ wkid: resolvedWkid, wkt: imagery.wkt });
    if (imgCrs.isLocalCartesian || !imgCrs.fromWgs84) return null;

    const out = new Float32Array(n * 2);
    let inside = 0;
    for (let i = 0; i < n; i++) {
      const lon = dem.wgs84Coords[i * 2];
      const lat = dem.wgs84Coords[i * 2 + 1];
      const projected = imgCrs.fromWgs84(lon, lat);
      if (!projected) {
        out[i * 2] = -1;
        out[i * 2 + 1] = -1;
        continue;
      }
      const [u, v] = mapPointToUv(
        projected[0],
        projected[1],
        affine,
        det,
        imagery.width,
        imagery.height,
      );
      out[i * 2] = u;
      out[i * 2 + 1] = v;
      if (u >= 0 && u <= 1 && v >= 0 && v <= 1) inside++;
    }
    const coveragePercent = (inside / Math.max(1, n)) * 100;
    return coveragePercent >= 0.5 ? { uvs: out, coveragePercent } : null;
  };

  // Same CRS or world-file-without-PRJ sharing the DEM's native CRS -> fastest & exact
  const sameWkid = Boolean(dem.wkid && imagery.wkid && dem.wkid === imagery.wkid);
  const worldFileInheritsDemCrs = !imagery.wkid && !imagery.wkt && !imagery.isGeographicGuess;

  if (sameWkid || worldFileInheritsDemCrs) {
    const direct = tryDirectNative();
    if (direct) return direct;
  }

  // Cross-CRS projection via WGS84 (e.g. DEM in UTM / State Plane, imagery in WGS84 or vice versa)
  const cross = tryViaWgs84();
  if (cross) return cross;

  // Final attempt: direct native match (covers matching local/custom projected coordinates)
  if (!sameWkid && !worldFileInheritsDemCrs) {
    const direct = tryDirectNative();
    if (direct) return direct;
  }

  return null;
}

/**
 * Test whether a georeferenced imagery asset overlaps a DEM mesh in real-world coordinates.
 */
export function doesImageryOverlapDem(
  demGroup: THREE.Group,
  imagery: ParsedImageryAsset,
): boolean {
  const found = findDemMesh(demGroup);
  if (!found || !imagery.affine) return false;
  return computeGeoreferencedDemUvs(found.dem, imagery) !== null;
}

/**
 * Drape (or clear) an RGB GeoTIFF or JPG+JGW texture onto a DEM Three.js Group.
 * Updates the DEM mesh UVs accurately in-place and binds the texture without disposing
 * shared imagery assets (so the same imagery can be switched across DEMs freely).
 */
export function applyImageryDrapeToDem(
  demGroup: THREE.Group,
  imagery: ParsedImageryAsset | null,
): DrapeResult {
  const found = findDemMesh(demGroup);
  if (!found) {
    return { mode: null, coveragePercent: 0 };
  }

  const { mesh, dem } = found;
  const geom = mesh.geometry as THREE.BufferGeometry;
  const mat = mesh.material as THREE.MeshStandardMaterial;
  const uvAttr = geom.getAttribute('uv') as THREE.BufferAttribute | undefined;

  if (!imagery) {
    if (uvAttr && uvAttr.array.length === dem.defaultUvs.length) {
      (uvAttr.array as Float32Array).set(dem.defaultUvs);
      uvAttr.needsUpdate = true;
    }
    mat.map = null;
    mat.needsUpdate = true;
    return { mode: null, coveragePercent: 0 };
  }

  const georefResult = computeGeoreferencedDemUvs(dem, imagery);
  if (georefResult) {
    if (uvAttr && uvAttr.array.length === georefResult.uvs.length) {
      (uvAttr.array as Float32Array).set(georefResult.uvs);
      uvAttr.needsUpdate = true;
    }
    mat.map = imagery.texture;
    mat.needsUpdate = true;
    return {
      mode: 'georeferenced',
      coveragePercent: georefResult.coveragePercent,
    };
  }

  // Fallback: fit imagery cleanly across DEM bounds using normalized 0..1 UVs
  if (uvAttr && uvAttr.array.length === dem.defaultUvs.length) {
    (uvAttr.array as Float32Array).set(dem.defaultUvs);
    uvAttr.needsUpdate = true;
  }
  mat.map = imagery.texture;
  mat.needsUpdate = true;
  return {
    mode: 'stretched',
    coveragePercent: 100,
  };
}

/**
 * Helper to extract the lowercase filename stem (without extension) for pairing
 * companion sidecars like `ortho_site.jpg` + `ortho_site.jgw` + `ortho_site.prj`.
 */
export function getFileStem(fileName: string): string {
  const base = fileName.split(/[/\\]/).pop() ?? fileName;
  const dot = base.lastIndexOf('.');
  return (dot > 0 ? base.slice(0, dot) : base).toLowerCase();
}

export function isWorldFileName(fileName: string): boolean {
  return /\.(jgw|jpgw|jpegw|tfw|tifw|tiffw|wld)$/i.test(fileName);
}

export function isJpgFileName(fileName: string): boolean {
  return /\.(jpg|jpeg)$/i.test(fileName);
}

export function isPrjFileName(fileName: string): boolean {
  return /\.prj$/i.test(fileName);
}

export function getSpatialRefFallback(wkid: number): SpatialReferenceInfo {
  return getSpatialReferenceInfo(wkid);
}
