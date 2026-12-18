import { unzip, zip, strFromU8, strToU8, type AsyncZippable } from 'fflate';
import type {
  ActiveCrsConfig,
  CameraInterpolationMode,
  CameraKeyframe,
  ElevationUnit,
  GeoPoint,
  ImageryTextureMeta,
  KmlLayerMeta,
  ModelLayerMeta,
  ProfilePointAnnotation,
  SceneGeometryFeature,
  VideoTimingMode,
} from '../types/geospatial';
import type { ProfileExportTheme } from './profileExporter';

export const PROJECT_FILE_EXTENSION = '.tvw';
export const PROJECT_SCHEMA_VERSION = 1;

export interface SerializedModelEntry {
  meta: ModelLayerMeta;
  assetPath: string;
  sourceFileName: string;
}

export interface SerializedImageryEntry {
  meta: ImageryTextureMeta;
  assetPath: string;
  sourceFileName: string;
  worldFileName?: string;
  worldFileText?: string;
  prjText?: string;
}

export interface SerializedProfileState {
  title: string;
  sampleCount: number;
  exportTheme: ProfileExportTheme;
  vertices: [number, number, number][];
  annotations: ProfilePointAnnotation[];
}

export interface SerializedVideoState {
  keyframes: CameraKeyframe[];
  showCameraPath: boolean;
  interpolation: CameraInterpolationMode;
  loop: boolean;
  timingMode: VideoTimingMode;
  overallDuration: number;
  resolution: '720p' | '1080p' | 'viewport';
  fps: number;
}

export interface SerializedCameraState {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

export interface TerraViewProjectFile {
  schemaVersion: number;
  app: 'TerraView' | 'TerraSLPK';
  webShareOptimized?: boolean;
  projectName: string;
  savedAt: string;
  worldOrigin: GeoPoint;
  activeCrs: ActiveCrsConfig;
  elevationUnit: ElevationUnit;
  verticalExaggeration: number;
  showGrid: boolean;
  autoOrbitSpeed: number;
  autoOrbitReverse: boolean;
  camera: SerializedCameraState | null;
  models: SerializedModelEntry[];
  imageryLayers?: SerializedImageryEntry[];
  kmlLayers: KmlLayerMeta[];
  geometryFeatures: SceneGeometryFeature[];
  profile: SerializedProfileState | null;
  video: SerializedVideoState;
}

export interface ModelSourceAsset {
  fileName: string;
  bytes: Uint8Array;
}

export interface ImagerySourceAsset {
  fileName: string;
  bytes: Uint8Array;
  worldFileName?: string;
  worldFileText?: string;
  prjText?: string;
}

export interface ProjectSerializeInput {
  projectName: string;
  worldOrigin: GeoPoint;
  activeCrs: ActiveCrsConfig;
  elevationUnit: ElevationUnit;
  verticalExaggeration: number;
  showGrid: boolean;
  autoOrbitSpeed: number;
  autoOrbitReverse: boolean;
  camera: SerializedCameraState | null;
  modelLayers: ModelLayerMeta[];
  modelSources: Map<string, ModelSourceAsset>;
  imageryLayers?: ImageryTextureMeta[];
  imagerySources?: Map<string, ImagerySourceAsset>;
  kmlLayers: KmlLayerMeta[];
  geometryFeatures: SceneGeometryFeature[];
  profile: SerializedProfileState | null;
  video: SerializedVideoState;
}

export interface LoadedProjectBundle {
  project: TerraViewProjectFile;
  modelAssets: Map<string, Uint8Array>;
  imageryAssets: Map<string, Uint8Array>;
}

function sanitizeArchiveSegment(input: string): string {
  const cleaned = input.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '');
  return cleaned || 'asset';
}

export function sanitizeProjectFilename(projectName: string): string {
  const base = projectName
    .trim()
    .replace(/[<>:"/\\|?*]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/^_+|_+$/g, '');
  const safe = base || 'TerraView_Project';
  return safe.toLowerCase().endsWith(PROJECT_FILE_EXTENSION)
    ? safe
    : `${safe}${PROJECT_FILE_EXTENSION}`;
}

export function isProjectFileName(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return lower.endsWith('.tvw') || lower.endsWith('.terraslpk');
}

/**
 * Pack full workspace state (layers + embedded 3D model binaries, KML overlays,
 * geometry, 3D profile, video keyframes, CRS, and camera) into a portable .tvw ZIP archive.
 */
export async function serializeProjectToZip(input: ProjectSerializeInput): Promise<Uint8Array> {
  const zipEntries: AsyncZippable = {};
  const serializedModels: SerializedModelEntry[] = [];

  for (let i = 0; i < input.modelLayers.length; i++) {
    const meta = input.modelLayers[i];
    const source = input.modelSources.get(meta.id);
    if (!source) {
      throw new Error(
        `Original file data for model "${meta.name}" is unavailable. Re-import the model before saving.`,
      );
    }
    const safeFileName = sanitizeArchiveSegment(source.fileName);
    const assetPath = `assets/${String(i + 1).padStart(2, '0')}_${sanitizeArchiveSegment(meta.id)}_${safeFileName}`;

    // Store binary 3D assets uncompressed (level: 0) since .slpk/.glb are already compressed/binary
    zipEntries[assetPath] = [source.bytes, { level: 0 }];
    serializedModels.push({
      meta,
      assetPath,
      sourceFileName: source.fileName,
    });
  }

  const serializedImagery: SerializedImageryEntry[] = [];
  const imgList = input.imageryLayers ?? [];
  for (let i = 0; i < imgList.length; i++) {
    const meta = imgList[i];
    const source = input.imagerySources?.get(meta.id);
    if (!source) continue;
    const safeFileName = sanitizeArchiveSegment(source.fileName);
    const assetPath = `imagery/${String(i + 1).padStart(2, '0')}_${sanitizeArchiveSegment(meta.id)}_${safeFileName}`;
    zipEntries[assetPath] = [source.bytes, { level: 0 }];
    serializedImagery.push({
      meta,
      assetPath,
      sourceFileName: source.fileName,
      worldFileName: source.worldFileName,
      worldFileText: source.worldFileText,
      prjText: source.prjText,
    });
  }

  const projectPayload: TerraViewProjectFile = {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    app: 'TerraView',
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
    imageryLayers: serializedImagery,
    kmlLayers: input.kmlLayers,
    geometryFeatures: input.geometryFeatures,
    profile: input.profile,
    video: input.video,
  };

  zipEntries['project.json'] = [strToU8(JSON.stringify(projectPayload, null, 2)), { level: 6 }];

  return new Promise<Uint8Array>((resolve, reject) => {
    zip(zipEntries, (err, data) => {
      if (err) {
        reject(new Error(`Failed to package project file: ${err.message}`));
      } else {
        resolve(data);
      }
    });
  });
}

/**
 * Unpack and validate a .tvw project archive back into workspace state and model assets.
 */
export async function deserializeProjectFromZip(bytes: Uint8Array): Promise<LoadedProjectBundle> {
  const files = await new Promise<Record<string, Uint8Array>>((resolve, reject) => {
    unzip(bytes, (err, unpacked) => {
      if (err) {
        reject(new Error(`Invalid or corrupted .tvw project archive: ${err.message}`));
      } else {
        resolve(unpacked);
      }
    });
  });

  const manifestBytes = files['project.json'];
  if (!manifestBytes) {
    throw new Error('This file is not a valid TerraView project (missing project.json).');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(strFromU8(manifestBytes));
  } catch {
    throw new Error('Project manifest (project.json) is corrupted and could not be parsed.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Project manifest has an invalid structure.');
  }

  const project = parsed as TerraViewProjectFile;
  if (typeof project.schemaVersion !== 'number' || project.schemaVersion > PROJECT_SCHEMA_VERSION) {
    throw new Error(
      `Unsupported project schema version (${String(project.schemaVersion)}). Please update TerraView.`,
    );
  }

  const modelAssets = new Map<string, Uint8Array>();
  for (const entry of project.models ?? []) {
    const assetBytes = files[entry.assetPath];
    if (assetBytes) {
      modelAssets.set(entry.meta.id, assetBytes);
    }
  }

  const imageryAssets = new Map<string, Uint8Array>();
  for (const entry of project.imageryLayers ?? []) {
    const assetBytes = files[entry.assetPath];
    if (assetBytes) {
      imageryAssets.set(entry.meta.id, assetBytes);
    }
  }

  return { project, modelAssets, imageryAssets };
}
