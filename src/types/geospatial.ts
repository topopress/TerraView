export interface GeoPoint {
  lat: number; // WGS84 latitude in degrees
  lon: number; // WGS84 longitude in degrees
  alt: number; // Elevation in meters (ellipsoidal / MSL)
}

export interface GeoBounds {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
  minAlt: number;
  maxAlt: number;
}

export interface SpatialReferenceInfo {
  wkid: number;
  vcsWkid?: number;
  name: string;
}

export interface ModelLayerMeta {
  id: string;
  name: string;
  format: 'slpk' | 'tif' | 'las' | 'glb' | 'gltf' | 'obj';
  visible: boolean;
  opacity: number;
  verticalOffset: number;
  wireframe: boolean;
  /** Screen-space point size in pixels for .las / point cloud layers */
  pointSize?: number;
  origin: GeoPoint;
  spatialReference: SpatialReferenceInfo;
  bounds: GeoBounds;
  stats: {
    nodeCount: number;
    meshCount: number;
    triangleCount: number;
    vertexCount: number;
    fileSizeBytes: number;
    textured: boolean;
  };
  notes?: string;
  diagnostics?: string;
  /** Optional ID of an imported ImageryTextureMeta draped over this DEM layer */
  drapedTextureId?: string | null;
  /** Indicates how the draped imagery was aligned onto the DEM */
  drapedTextureMode?: 'georeferenced' | 'stretched' | null;
}

export interface ImageryTextureMeta {
  id: string;
  name: string;
  format: 'tif' | 'jpg';
  width: number;
  height: number;
  fileSizeBytes: number;
  hasGeoref: boolean;
  hasWorldFile: boolean;
  worldFileName?: string;
  spatialReference: SpatialReferenceInfo;
  bounds?: GeoBounds;
  notes?: string;
}

export type KmlAltitudeMode =
  | 'absolute'
  | 'relativeToGround'
  | 'clampToGround'
  | 'relativeToSeaFloor'
  | 'clampToSeaFloor';

export type KmlAltitudeOverride = 'file' | 'absolute' | 'relativeToGround' | 'snapToMesh';

export interface KmlFeature {
  id: string;
  name: string;
  description?: string;
  geometryType: 'LineString' | 'Polygon' | 'Point';
  coordinates: GeoPoint[];
  altitudeMode: KmlAltitudeMode;
  extrude: boolean;
  color: string;
  opacity: number;
  width: number;
  minAlt: number;
  maxAlt: number;
  lengthMeters: number;
}

export interface KmlLayerMeta {
  id: string;
  name: string;
  format: 'kml' | 'kmz';
  visible: boolean;
  opacity: number;
  verticalOffset: number;
  colorOverride: string | null;
  lineWidthScale: number;
  showCurtains: boolean;
  showVertices: boolean;
  altitudeModeOverride: KmlAltitudeOverride;
  bounds: GeoBounds;
  center: GeoPoint;
  features: KmlFeature[];
  fileSizeBytes: number;
  totalLengthMeters: number;
}

export interface CursorGeoReadout {
  lat: number;
  lon: number;
  alt: number;
  east: number;
  north: number;
  hitLabel?: string;
}

export interface MeasurementResult {
  pointA: GeoPoint;
  pointB: GeoPoint;
  localA: [number, number, number];
  localB: [number, number, number];
  slopeDistance: number;
  horizontalDistance: number;
  deltaElevation: number;
  bearingDeg: number;
}

export type CameraPreset = 'perspective' | 'top' | 'north' | 'east' | 'west' | 'fit';
export type ElevationUnit = 'm' | 'ft';
export type DockTab = 'layers' | 'camera' | 'geometry' | 'profile' | 'video' | 'geolocation';

export type GeometryKind = 'point' | 'line' | 'polygon';
export type GeometryDrawTool = 'none' | 'point' | 'line' | 'polygon';

export interface GeometryVertex {
  local: [number, number, number]; // Unexaggerated local ENU meters (x = East, y = Up, z = South)
  geo: GeoPoint;
}

export interface GeometryMeasurements {
  horizontalLengthMeters: number;
  slopeLengthMeters: number;
  deltaElevationMeters: number;
  avgSlopePercent: number;
  bearingDeg?: number;
  perimeter2DMeters: number;
  perimeter3DMeters: number;
  area2DSqMeters: number;
  area3DSqMeters: number;
  minElevationMeters: number;
  maxElevationMeters: number;
  meanElevationMeters: number;
}

export interface SceneGeometryFeature {
  id: string;
  kind: GeometryKind;
  name: string;
  color: string;
  visible: boolean;
  vertices: GeometryVertex[];
  measurements: GeometryMeasurements;
}

export type ActiveCrsConfig =
  | { kind: 'wgs84' }
  | {
      kind: 'stateplane';
      datum: 'NAD83' | 'NAD27';
      state: string;
      zoneId: string;
      unit: 'm' | 'us-ft';
    };

export interface ProfileSamplePoint {
  distance: number; // Horizontal cumulative distance from start (meters)
  surfaceDistance: number; // 3D surface cumulative distance (meters)
  elevation: number; // Unexaggerated real-world elevation (meters)
  localX: number;
  localY: number; // Unexaggerated local ENU Y (meters)
  localZ: number;
  geo: GeoPoint;
  slopePercent: number; // Local grade %
  hasHit: boolean;
}

export interface ProfileVertexMarker {
  label: string;
  distance: number;
  elevation: number;
  local: [number, number, number];
  geo: GeoPoint;
}

export interface ProfilePointAnnotation {
  id: string;
  name: string;
  distance: number; // Horizontal station distance along the profile (meters)
  elevation: number; // Unexaggerated real-world elevation (meters)
  localX: number;
  localY: number; // Unexaggerated local ENU Y (meters)
  localZ: number;
  geo: GeoPoint;
}

export interface ElevationProfileData {
  id: string;
  title: string;
  samples: ProfileSamplePoint[];
  vertices: ProfileVertexMarker[];
  annotations?: ProfilePointAnnotation[];
  horizontalLength: number;
  surfaceLength: number;
  minElevation: number;
  maxElevation: number;
  meanElevation: number;
  netElevationChange: number;
  elevationGain: number;
  elevationLoss: number;
  maxSlopePercent: number;
  avgSlopePercent: number;
  crsName: string;
}

export type CameraInterpolationMode = 'smooth' | 'linear';
export type VideoTimingMode = 'even' | 'manual';

export interface CameraKeyframe {
  id: string;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  /** Seconds to travel from this keyframe to the next keyframe */
  durationToNext: number;
  /** Optional per-layer model opacity values (0..1) keyed by ModelLayerMeta.id */
  layerOpacities?: Record<string, number>;
  thumbnail?: string;
}

export interface VideoExportOptions {
  width: number;
  height: number;
  fps: number;
  interpolation: CameraInterpolationMode;
  loop: boolean;
  hidePathPreview: boolean;
}

export interface VideoExportProgress {
  active: boolean;
  currentFrame: number;
  totalFrames: number;
  percent: number;
  statusText: string;
}

export interface DesktopAPI {
  isElectron: boolean;
  platform: string;
  openFilesDialog: () => Promise<string[]>;
  saveProjectDialog?: (defaultName: string, bytes: Uint8Array) => Promise<string | null>;
  readFile: (filePath: string) => Promise<{ name: string; size: number; bytes: Uint8Array }>;
  getLaunchFiles: () => Promise<string[]>;
  onOpenFiles: (callback: (paths: string[]) => void) => () => void;
}

declare global {
  interface Window {
    desktopAPI?: DesktopAPI;
  }
}
