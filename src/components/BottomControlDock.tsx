import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  Crosshair,
  Eye,
  EyeOff,
  FileDown,
  FilePlus2,
  Film,
  FolderOpen,
  Grid,
  Image,
  Layers,
  MapPin,
  Maximize2,
  Minus,
  Pause,
  Pencil,
  PenTool,
  Pentagon,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  RotateCcw,
  RotateCw,
  Ruler,
  Route,
  Save,
  Share2,
  Spline,
  Square,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import type {
  ActiveCrsConfig,
  CameraInterpolationMode,
  CameraKeyframe,
  CameraPreset,
  CursorGeoReadout,
  DockTab,
  ElevationProfileData,
  ElevationUnit,
  GeoPoint,
  GeometryDrawTool,
  GeometryVertex,
  ImageryTextureMeta,
  KmlAltitudeOverride,
  KmlLayerMeta,
  MeasurementResult,
  ModelLayerMeta,
  ProfilePointAnnotation,
  ProfileSamplePoint,
  SceneGeometryFeature,
  VideoExportProgress,
  VideoTimingMode,
} from '../types/geospatial';
import {
  formatActiveCrsLabel,
  formatDistance,
  formatElevation,
  formatFileSize,
  formatLat,
  formatLon,
  formatShortActiveCrsLabel,
  statePlaneToWgs84,
  wgs84ToStatePlane,
} from '../geospatial/geoMath';
import {
  US_STATE_NAMES,
  US_STATE_PLANE_ZONES,
  findNearestStatePlaneZone,
  getStatePlaneEpsg,
  type StatePlaneDatum,
  type StatePlaneUnit,
} from '../geospatial/statePlaneZones';
import { getCameraPathDuration } from '../scene/cameraPath';
import { computeGeometryMeasurements, formatArea } from '../scene/geometryBuilder';
import type { ProfileExportTheme } from '../scene/profileExporter';
import { ProfileChart } from './ProfileChart';

interface BottomControlDockProps {
  projectName: string;
  onProjectNameChange: (name: string) => void;
  isSavingProject: boolean;
  isLoadingFiles: boolean;
  onSaveProject: () => void;
  onOpenProject: () => void;
  onNewProject: () => void;
  onOpenShareModal: () => void;
  activeTab: DockTab;
  onTabChange: (tab: DockTab) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  cursorGeo: CursorGeoReadout | null;
  worldOrigin: GeoPoint;
  onUpdateWorldOrigin: (origin: GeoPoint) => void;
  activeCrs: ActiveCrsConfig;
  onActiveCrsChange: (crs: ActiveCrsConfig) => void;
  azimuthDeg: number;
  onResetNorth: () => void;
  elevationUnit: ElevationUnit;
  onElevationUnitChange: (unit: ElevationUnit) => void;
  verticalExaggeration: number;
  onVerticalExaggerationChange: (val: number) => void;
  showGrid: boolean;
  onToggleGrid: () => void;
  autoOrbit: boolean;
  onToggleAutoOrbit: () => void;
  autoOrbitSpeed: number;
  onAutoOrbitSpeedChange: (degPerSec: number) => void;
  autoOrbitReverse: boolean;
  onToggleAutoOrbitReverse: () => void;
  measureMode: boolean;
  onToggleMeasureMode: () => void;
  measurement: MeasurementResult | null;
  pendingMeasurePoint: GeoPoint | null;
  onClearMeasurement: () => void;
  // 3D Geometry (Points, Lines, Polygons with Labels & Measurements)
  geometryDrawTool: GeometryDrawTool;
  onSelectGeometryTool: (tool: GeometryDrawTool) => void;
  geometryFeatures: SceneGeometryFeature[];
  draftGeometryVertices: GeometryVertex[];
  highlightedGeometryId: string | null;
  focusGeometryId: string | null;
  onFinishGeometryDraft: () => void;
  onUndoGeometryVertex: () => void;
  onCancelGeometryDraft: () => void;
  onRenameGeometry: (id: string, name: string) => void;
  onToggleGeometryVisibility: (id: string) => void;
  onCycleGeometryColor: (id: string) => void;
  onRemoveGeometry: (id: string) => void;
  onClearAllGeometry: () => void;
  onHighlightGeometry: (id: string | null) => void;
  onFocusGeometry: (feature: SceneGeometryFeature) => void;
  modelLayers: ModelLayerMeta[];
  imageryLayers: ImageryTextureMeta[];
  kmlLayers: KmlLayerMeta[];
  onUpdateModelLayer: (id: string, patch: Partial<ModelLayerMeta>) => void;
  onRemoveModelLayer: (id: string) => void;
  onFocusModelLayer: (layer: ModelLayerMeta) => void;
  onAssignDemDrapeTexture: (demId: string, imageryId: string | null) => void;
  onUploadDemDrapeImage: (demId: string) => void;
  onRemoveImageryLayer: (imageryId: string) => void;
  onUpdateKmlLayer: (id: string, patch: Partial<KmlLayerMeta>) => void;
  onRemoveKmlLayer: (id: string) => void;
  onFocusKmlLayer: (layer: KmlLayerMeta) => void;
  onCameraPreset: (preset: CameraPreset) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onImportClick: () => void;
  // Video Keyframe & Export Props
  cameraKeyframes: CameraKeyframe[];
  showCameraPath: boolean;
  onToggleCameraPath: () => void;
  cameraInterpolation: CameraInterpolationMode;
  onCameraInterpolationChange: (mode: CameraInterpolationMode) => void;
  cameraPathLoop: boolean;
  onToggleCameraPathLoop: () => void;
  videoTimingMode: VideoTimingMode;
  onVideoTimingModeChange: (mode: VideoTimingMode) => void;
  overallVideoDuration: number;
  onOverallVideoDurationChange: (seconds: number) => void;
  isPreviewPlaying: boolean;
  previewTimeSec: number;
  onTogglePreviewPlay: () => void;
  onScrubPreviewTime: (timeSec: number) => void;
  onAddKeyframe: () => void;
  onAutoOrbitKeyframes: () => void;
  onJumpToKeyframe: (kf: CameraKeyframe) => void;
  onUpdateKeyframePose: (id: string) => void;
  onUpdateKeyframeMeta: (id: string, patch: Partial<Pick<CameraKeyframe, 'label' | 'durationToNext'>>) => void;
  onUpdateKeyframeLayerOpacity: (keyframeId: string, layerId: string, opacity: number) => void;
  onMoveKeyframe: (index: number, direction: -1 | 1) => void;
  onRemoveKeyframe: (id: string) => void;
  onClearKeyframes: () => void;
  videoResolution: '720p' | '1080p' | 'viewport';
  onVideoResolutionChange: (res: '720p' | '1080p' | 'viewport') => void;
  videoFps: number;
  onVideoFpsChange: (fps: number) => void;
  videoExportProgress: VideoExportProgress | null;
  onStartVideoExport: () => void;
  onCancelVideoExport: () => void;
  // 3D Elevation Profile Props
  profileDrawMode: boolean;
  onToggleProfileDrawMode: () => void;
  profilePointMode: boolean;
  onToggleProfilePointMode: () => void;
  profileVertexCount: number;
  profileData: ElevationProfileData | null;
  profileAnnotations: ProfilePointAnnotation[];
  highlightedProfilePointId: string | null;
  focusProfilePointId: string | null;
  onPlaceProfilePoint: (sample: ProfileSamplePoint) => void;
  onRenameProfilePoint: (id: string, name: string) => void;
  onRemoveProfilePoint: (id: string) => void;
  onClearProfilePoints: () => void;
  onHighlightProfilePoint: (id: string | null) => void;
  onSelectProfilePoint: (id: string) => void;
  profileTitle: string;
  onProfileTitleChange: (title: string) => void;
  profileSampleCount: number;
  onProfileSampleCountChange: (count: number) => void;
  profileExportTheme: ProfileExportTheme;
  onProfileExportThemeChange: (theme: ProfileExportTheme) => void;
  onGenerateCenterProfile: () => void;
  onUndoProfilePoint: () => void;
  onClearProfile: () => void;
  onProfileHoverSample: (sample: ProfileSamplePoint | null) => void;
  onExportProfile: (format: 'pdf' | 'png' | 'jpg') => void;
}

export function BottomControlDock({
  projectName,
  onProjectNameChange,
  isSavingProject,
  isLoadingFiles,
  onSaveProject,
  onOpenProject,
  onNewProject,
  onOpenShareModal,
  activeTab,
  onTabChange,
  collapsed,
  onToggleCollapse,
  cursorGeo,
  worldOrigin,
  onUpdateWorldOrigin,
  activeCrs,
  onActiveCrsChange,
  azimuthDeg,
  onResetNorth,
  elevationUnit,
  onElevationUnitChange,
  verticalExaggeration,
  onVerticalExaggerationChange,
  showGrid,
  onToggleGrid,
  autoOrbit,
  onToggleAutoOrbit,
  autoOrbitSpeed,
  onAutoOrbitSpeedChange,
  autoOrbitReverse,
  onToggleAutoOrbitReverse,
  measureMode,
  onToggleMeasureMode,
  measurement,
  pendingMeasurePoint,
  onClearMeasurement,
  geometryDrawTool,
  onSelectGeometryTool,
  geometryFeatures,
  draftGeometryVertices,
  highlightedGeometryId,
  focusGeometryId,
  onFinishGeometryDraft,
  onUndoGeometryVertex,
  onCancelGeometryDraft,
  onRenameGeometry,
  onToggleGeometryVisibility,
  onCycleGeometryColor,
  onRemoveGeometry,
  onClearAllGeometry,
  onHighlightGeometry,
  onFocusGeometry,
  modelLayers,
  imageryLayers,
  kmlLayers,
  onUpdateModelLayer,
  onRemoveModelLayer,
  onFocusModelLayer,
  onAssignDemDrapeTexture,
  onUploadDemDrapeImage,
  onRemoveImageryLayer,
  onUpdateKmlLayer,
  onRemoveKmlLayer,
  onFocusKmlLayer,
  onCameraPreset,
  onZoomIn,
  onZoomOut,
  onImportClick,
  cameraKeyframes,
  showCameraPath,
  onToggleCameraPath,
  cameraInterpolation,
  onCameraInterpolationChange,
  cameraPathLoop,
  onToggleCameraPathLoop,
  videoTimingMode,
  onVideoTimingModeChange,
  overallVideoDuration,
  onOverallVideoDurationChange,
  isPreviewPlaying,
  previewTimeSec,
  onTogglePreviewPlay,
  onScrubPreviewTime,
  onAddKeyframe,
  onAutoOrbitKeyframes,
  onJumpToKeyframe,
  onUpdateKeyframePose,
  onUpdateKeyframeMeta,
  onUpdateKeyframeLayerOpacity,
  onMoveKeyframe,
  onRemoveKeyframe,
  onClearKeyframes,
  videoResolution,
  onVideoResolutionChange,
  videoFps,
  onVideoFpsChange,
  videoExportProgress,
  onStartVideoExport,
  onCancelVideoExport,
  profileDrawMode,
  onToggleProfileDrawMode,
  profilePointMode,
  onToggleProfilePointMode,
  profileVertexCount,
  profileData,
  profileAnnotations,
  highlightedProfilePointId,
  focusProfilePointId,
  onPlaceProfilePoint,
  onRenameProfilePoint,
  onRemoveProfilePoint,
  onClearProfilePoints,
  onHighlightProfilePoint,
  onSelectProfilePoint,
  profileTitle,
  onProfileTitleChange,
  profileSampleCount,
  onProfileSampleCountChange,
  profileExportTheme,
  onProfileExportThemeChange,
  onGenerateCenterProfile,
  onUndoProfilePoint,
  onClearProfile,
  onProfileHoverSample,
  onExportProfile,
}: BottomControlDockProps) {
  const pointInputRefs = useRef<Map<string, HTMLInputElement>>(new Map());
  const geometryInputRefs = useRef<Map<string, HTMLInputElement>>(new Map());
  const layerNameInputRefs = useRef<Map<string, HTMLInputElement>>(new Map());
  const [originLatDraft, setOriginLatDraft] = useState(worldOrigin.lat.toFixed(6));
  const [originLonDraft, setOriginLonDraft] = useState(worldOrigin.lon.toFixed(6));
  const [originAltDraft, setOriginAltDraft] = useState(worldOrigin.alt.toFixed(2));
  const [originEastDraft, setOriginEastDraft] = useState('');
  const [originNorthDraft, setOriginNorthDraft] = useState('');
  const [originSpElevDraft, setOriginSpElevDraft] = useState('');

  useEffect(() => {
    if (!focusProfilePointId) return;
    const t = window.setTimeout(() => {
      const el = pointInputRefs.current.get(focusProfilePointId);
      if (el) {
        el.focus();
        el.select();
      }
    }, 30);
    return () => window.clearTimeout(t);
  }, [focusProfilePointId, profileAnnotations.length]);

  useEffect(() => {
    if (!focusGeometryId) return;
    const t = window.setTimeout(() => {
      const el = geometryInputRefs.current.get(focusGeometryId);
      if (el) {
        el.focus();
        el.select();
      }
    }, 30);
    return () => window.clearTimeout(t);
  }, [focusGeometryId, geometryFeatures.length]);

  useEffect(() => {
    setOriginLatDraft(worldOrigin.lat.toFixed(6));
    setOriginLonDraft(worldOrigin.lon.toFixed(6));
    setOriginAltDraft(worldOrigin.alt.toFixed(2));
    if (activeCrs.kind === 'stateplane') {
      const sp = wgs84ToStatePlane(worldOrigin, activeCrs.zoneId, activeCrs.unit);
      if (sp) {
        setOriginEastDraft(sp.easting.toFixed(2));
        setOriginNorthDraft(sp.northing.toFixed(2));
        setOriginSpElevDraft(sp.elevation.toFixed(2));
      }
    }
  }, [worldOrigin.lat, worldOrigin.lon, worldOrigin.alt, activeCrs]);

  const syncDraftsFromOrigin = (pt: GeoPoint) => {
    setOriginLatDraft(pt.lat.toFixed(6));
    setOriginLonDraft(pt.lon.toFixed(6));
    setOriginAltDraft(pt.alt.toFixed(2));
    if (activeCrs.kind === 'stateplane') {
      const sp = wgs84ToStatePlane(pt, activeCrs.zoneId, activeCrs.unit);
      if (sp) {
        setOriginEastDraft(sp.easting.toFixed(2));
        setOriginNorthDraft(sp.northing.toFixed(2));
        setOriginSpElevDraft(sp.elevation.toFixed(2));
      }
    }
  };

  const handleApplyOrigin = () => {
    if (activeCrs.kind === 'stateplane') {
      const east = Number(originEastDraft.replace(/,/g, ''));
      const north = Number(originNorthDraft.replace(/,/g, ''));
      const elev = Number(originSpElevDraft.replace(/,/g, ''));
      if (Number.isFinite(east) && Number.isFinite(north) && Number.isFinite(elev)) {
        const wgs = statePlaneToWgs84(east, north, elev, activeCrs.zoneId, activeCrs.unit);
        if (wgs) {
          onUpdateWorldOrigin(wgs);
        }
      }
      return;
    }

    const lat = Number(originLatDraft);
    const lon = Number(originLonDraft);
    const alt = Number(originAltDraft);
    if (
      Number.isFinite(lat) &&
      lat >= -90 &&
      lat <= 90 &&
      Number.isFinite(lon) &&
      lon >= -180 &&
      lon <= 180 &&
      Number.isFinite(alt)
    ) {
      onUpdateWorldOrigin({ lat, lon, alt });
    }
  };

  const handleSelectStatePlaneMode = (datum: StatePlaneDatum = 'NAD83') => {
    const unit: StatePlaneUnit = elevationUnit === 'ft' ? 'us-ft' : 'm';
    const nearest = findNearestStatePlaneZone(worldOrigin.lat, worldOrigin.lon, datum);
    onActiveCrsChange({
      kind: 'stateplane',
      datum: nearest.datum,
      state: nearest.state,
      zoneId: nearest.id,
      unit,
    });
  };

  const handleStatePlaneDatumChange = (datum: StatePlaneDatum) => {
    if (activeCrs.kind !== 'stateplane') return;
    const stateZones = US_STATE_PLANE_ZONES.filter(
      (z) => z.state === activeCrs.state && z.datum === datum,
    );
    const nextZone =
      stateZones[0] ?? findNearestStatePlaneZone(worldOrigin.lat, worldOrigin.lon, datum);
    onActiveCrsChange({
      kind: 'stateplane',
      datum,
      state: nextZone.state,
      zoneId: nextZone.id,
      unit: activeCrs.unit,
    });
  };

  const handleStatePlaneStateChange = (stateName: string) => {
    if (activeCrs.kind !== 'stateplane') return;
    const stateZones = US_STATE_PLANE_ZONES.filter(
      (z) => z.state === stateName && z.datum === activeCrs.datum,
    );
    if (stateZones.length === 0) return;
    onActiveCrsChange({
      ...activeCrs,
      state: stateName,
      zoneId: stateZones[0].id,
    });
  };

  const handleStatePlaneUnitChange = (unit: StatePlaneUnit) => {
    if (activeCrs.kind !== 'stateplane') return;
    onActiveCrsChange({ ...activeCrs, unit });
    onElevationUnitChange(unit === 'us-ft' ? 'ft' : 'm');
  };

  const displayPoint: GeoPoint = cursorGeo
    ? { lat: cursorGeo.lat, lon: cursorGeo.lon, alt: cursorGeo.alt }
    : worldOrigin;
  const displayStatePlane =
    activeCrs.kind === 'stateplane'
      ? wgs84ToStatePlane(displayPoint, activeCrs.zoneId, activeCrs.unit)
      : null;

  return (
    <div className="pointer-events-none fixed bottom-4 left-1/2 -translate-x-1/2 z-20 w-[min(980px,95vw)] flex flex-col items-center">
      {/* Measurement Floating Readout Strip (only when actively measuring or displaying result) */}
      {(measureMode || measurement) && (
        <div className="pointer-events-auto mb-2 px-4 py-2 rounded-lg bg-[#111722]/95 border border-sky-500/40 text-xs text-slate-200 flex items-center gap-4 shadow-lg">
          <span className="font-medium text-sky-400 whitespace-nowrap shrink-0">3D Measure</span>
          {measurement ? (
            <div className="flex items-center gap-3 font-mono tabular-nums text-slate-200 flex-wrap">
              <span>Slope {formatDistance(measurement.slopeDistance, elevationUnit)}</span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span>Horiz {formatDistance(measurement.horizontalDistance, elevationUnit)}</span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="text-amber-300">
                ΔElev {measurement.deltaElevation >= 0 ? '+' : ''}
                {formatElevation(measurement.deltaElevation, elevationUnit)}
              </span>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span>Az {measurement.bearingDeg.toFixed(1)}°</span>
            </div>
          ) : pendingMeasurePoint ? (
            <span className="text-slate-300">
              Start locked at {formatElevation(pendingMeasurePoint.alt, elevationUnit)} — click second point on 3D model
            </span>
          ) : (
            <span className="text-slate-300">
              Click any two points on the 3D surface to measure slope distance and elevation delta
            </span>
          )}
          <button
            type="button"
            onClick={onClearMeasurement}
            className="ml-auto text-slate-400 hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Clear
          </button>
        </div>
      )}

      {/* Active 3D Profile Drawing Helper Strip */}
      {profileDrawMode && (
        <div className="pointer-events-auto mb-2 px-4 py-2 rounded-lg bg-[#111722]/95 border border-teal-500/45 text-xs text-slate-200 flex items-center gap-3 shadow-lg">
          <span className="font-medium text-teal-300 whitespace-nowrap shrink-0">3D Profile</span>
          <span className="text-slate-300">
            {profileVertexCount === 0
              ? 'Click on the 3D model to place start point A'
              : profileVertexCount === 1
                ? 'Point A locked — click next point on the 3D model to sample elevation profile'
                : `${profileVertexCount} points placed — click to extend polyline or click Done`}
          </span>
          <div className="ml-auto flex items-center gap-2 shrink-0">
            {profileVertexCount > 0 && (
              <button
                type="button"
                onClick={onUndoProfilePoint}
                className="text-slate-300 hover:text-white transition-colors cursor-pointer"
              >
                Undo
              </button>
            )}
            <button
              type="button"
              onClick={onToggleProfileDrawMode}
              className="px-2 py-0.5 rounded bg-teal-500/20 border border-teal-500/50 text-teal-200 hover:bg-teal-500/30 transition-colors cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Active Profile Point Placement Helper Strip */}
      {profilePointMode && profileData && (
        <div className="pointer-events-auto mb-2 px-4 py-2 rounded-lg bg-[#111722]/95 border border-rose-500/50 text-xs text-slate-200 flex items-center gap-3 shadow-lg">
          <span className="font-medium text-rose-300 whitespace-nowrap shrink-0">Place Point</span>
          <span className="text-slate-300">
            Click anywhere along the 3D profile line (or on the chart below) to snap and name a point
          </span>
          <button
            type="button"
            onClick={onToggleProfilePointMode}
            className="ml-auto px-2 py-0.5 rounded bg-rose-500/20 border border-rose-500/50 text-rose-200 hover:bg-rose-500/30 transition-colors shrink-0 cursor-pointer"
          >
            Done
          </button>
        </div>
      )}

      {/* Active 3D Geometry Drawing Helper Strip */}
      {geometryDrawTool !== 'none' && (() => {
        const draftMetrics =
          (geometryDrawTool === 'line' && draftGeometryVertices.length >= 2) ||
          (geometryDrawTool === 'polygon' && draftGeometryVertices.length >= 3)
            ? computeGeometryMeasurements(geometryDrawTool, draftGeometryVertices)
            : null;
        const canFinish =
          (geometryDrawTool === 'line' && draftGeometryVertices.length >= 2) ||
          (geometryDrawTool === 'polygon' && draftGeometryVertices.length >= 3);

        return (
          <div className="pointer-events-auto mb-2 px-4 py-2 rounded-lg bg-[#111722]/95 border border-emerald-500/50 text-xs text-slate-200 flex items-center gap-3 shadow-lg flex-wrap">
            <span className="font-medium text-emerald-300 whitespace-nowrap shrink-0">
              {geometryDrawTool === 'point'
                ? 'Add 3D Point'
                : geometryDrawTool === 'line'
                  ? 'Draw 3D Line'
                  : 'Draw 3D Polygon'}
            </span>
            <span className="text-slate-300">
              {geometryDrawTool === 'point'
                ? 'Click anywhere on the 3D model to place a labeled point'
                : draftGeometryVertices.length === 0
                  ? `Click on the 3D model to place vertex 1`
                  : geometryDrawTool === 'line'
                    ? draftGeometryVertices.length === 1
                      ? '1 vertex placed — click next vertex (double-click or Enter to finish)'
                      : `${draftGeometryVertices.length} vertices · 2D ${formatDistance(draftMetrics?.horizontalLengthMeters ?? 0, elevationUnit)} · 3D ${formatDistance(draftMetrics?.slopeLengthMeters ?? 0, elevationUnit)}`
                    : draftGeometryVertices.length < 3
                      ? `${draftGeometryVertices.length} ${draftGeometryVertices.length === 1 ? 'vertex' : 'vertices'} placed — place at least 3 vertices to close polygon`
                      : `${draftGeometryVertices.length} vertices · Area ${formatArea(draftMetrics?.area2DSqMeters ?? 0, elevationUnit)} · Perim ${formatDistance(draftMetrics?.perimeter2DMeters ?? 0, elevationUnit)}`}
            </span>
            <div className="ml-auto flex items-center gap-2 shrink-0">
              {draftGeometryVertices.length > 0 && (
                <button
                  type="button"
                  onClick={onUndoGeometryVertex}
                  className="text-slate-300 hover:text-white transition-colors cursor-pointer"
                >
                  Undo
                </button>
              )}
              {canFinish && (
                <button
                  type="button"
                  onClick={onFinishGeometryDraft}
                  className="px-2.5 py-0.5 rounded bg-emerald-500 text-slate-950 font-semibold hover:bg-emerald-400 transition-colors cursor-pointer"
                >
                  Finish
                </button>
              )}
              <button
                type="button"
                onClick={onCancelGeometryDraft}
                className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-200 hover:text-white transition-colors cursor-pointer"
              >
                {geometryDrawTool === 'point' ? 'Done' : 'Cancel'}
              </button>
            </div>
          </div>
        );
      })()}

      {/* Always-visible Geolocation Telemetry & Dock Toggle Bar */}
      <div className="pointer-events-auto w-full rounded-t-xl border border-slate-700/70 bg-[#11161f]/95 px-4 py-2 flex items-center justify-between gap-4 shadow-xl"
        style={{ borderBottomLeftRadius: collapsed ? '0.75rem' : 0, borderBottomRightRadius: collapsed ? '0.75rem' : 0 }}
      >
        {/* Left: Live Cursor or Origin Coordinates (WGS84 or Active US State Plane) */}
        <div className="flex items-center gap-3 min-w-0 text-xs">
          <span
            className="text-slate-400 font-medium whitespace-nowrap shrink-0 max-w-[190px] truncate"
            title={formatActiveCrsLabel(activeCrs)}
          >
            {activeCrs.kind === 'stateplane'
              ? `${cursorGeo ? 'Cursor' : 'Origin'} ${formatShortActiveCrsLabel(activeCrs)}`
              : cursorGeo
                ? 'Cursor WGS84'
                : 'Scene Origin'}
          </span>
          <div className="flex items-center gap-2 font-mono tabular-nums text-slate-100 truncate">
            {displayStatePlane && activeCrs.kind === 'stateplane' ? (
              <>
                <span>
                  E {displayStatePlane.easting.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span>
                  N {displayStatePlane.northing.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="text-sky-300">
                  Z {displayStatePlane.elevation.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{' '}
                  {activeCrs.unit === 'us-ft' ? 'ftUS' : 'm'}
                </span>
              </>
            ) : (
              <>
                <span>{formatLat(displayPoint.lat)}</span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span>{formatLon(displayPoint.lon)}</span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="text-sky-300">{formatElevation(displayPoint.alt, elevationUnit)}</span>
              </>
            )}
            {cursorGeo?.hitLabel && (
              <>
                <span className="text-slate-600 hidden sm:inline" aria-hidden="true">·</span>
                <span className="text-slate-400 font-sans truncate hidden sm:inline max-w-[160px]">
                  {cursorGeo.hitLabel}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Right: Compass North Reset, Measure Toggle, Collapse Toggle */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onResetNorth}
            title="Reset camera heading to True North"
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono tabular-nums text-slate-300 hover:text-white hover:bg-slate-800/90 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Compass
              className="w-3.5 h-3.5 text-sky-400"
              style={{ transform: `rotate(${-azimuthDeg}deg)` }}
            />
            <span>N {Math.round(azimuthDeg).toString().padStart(3, '0')}°</span>
          </button>

          <button
            type="button"
            onClick={onToggleMeasureMode}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              measureMode
                ? 'bg-sky-500/20 text-sky-300 border border-sky-500/50'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/90 border border-transparent'
            }`}
          >
            <Ruler className="w-3.5 h-3.5" />
            <span>Measure</span>
          </button>

          <button
            type="button"
            onClick={onToggleCollapse}
            title="Toggle controls dock (H)"
            className="flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800/90 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{collapsed ? 'Show Controls' : 'Hide Controls'}</span>
          </button>
        </div>
      </div>

      {/* Collapsible Dock Body */}
      {!collapsed && (
        <div className="pointer-events-auto w-full rounded-b-xl border-x border-b border-slate-700/70 bg-[#0f141c]/96 shadow-2xl overflow-hidden">
          {/* Segmented Tab Strip + Project Controls */}
          <div className="flex flex-wrap items-center justify-between px-4 py-2 border-b border-slate-800/90 gap-3">
            <div className="flex items-center gap-1 bg-[#161c27] p-1 rounded-lg overflow-x-auto">
              {(
                [
                  { id: 'layers', label: `Layers (${modelLayers.length + kmlLayers.length})` },
                  { id: 'camera', label: 'Camera & Tools' },
                  {
                    id: 'geometry',
                    label:
                      geometryFeatures.length > 0
                        ? `Geometry (${geometryFeatures.length})`
                        : 'Geometry',
                  },
                  { id: 'profile', label: profileData ? '3D Profile ●' : '3D Profile' },
                  {
                    id: 'video',
                    label:
                      cameraKeyframes.length > 0
                        ? `Video (${cameraKeyframes.length})`
                        : 'Video Export',
                  },
                  { id: 'geolocation', label: 'Geolocation & CRS' },
                ] as { id: DockTab; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onTabChange(tab.id)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeTab === tab.id
                      ? 'bg-slate-700/90 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <input
                type="text"
                value={projectName}
                onChange={(e) => onProjectNameChange(e.target.value)}
                onBlur={(e) => {
                  if (!e.target.value.trim()) onProjectNameChange('Untitled Project');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === 'Escape') {
                    (e.target as HTMLInputElement).blur();
                  }
                }}
                aria-label="Project name"
                title="Project file name"
                className="w-32 sm:w-40 px-2 py-1 rounded-md bg-[#161c27] border border-slate-800 focus:border-sky-500/60 outline-none text-xs text-slate-200 truncate"
              />
              <button
                type="button"
                onClick={onSaveProject}
                disabled={isSavingProject || isLoadingFiles}
                title="Save project (.tvw) — Ctrl+S"
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-sky-500/15 border border-sky-500/40 text-sky-300 hover:bg-sky-500/25 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSavingProject ? 'Saving...' : 'Save'}</span>
              </button>
              <button
                type="button"
                onClick={onOpenProject}
                disabled={isLoadingFiles || isSavingProject}
                title="Open project (.tvw)"
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-[#161c27] border border-slate-700/80 text-slate-200 hover:text-white hover:border-slate-600 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
                <span>Open</span>
              </button>
              <button
                type="button"
                onClick={onOpenShareModal}
                disabled={isLoadingFiles || isSavingProject}
                title="Export Web Share package (.tvw) & generate browser share link"
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Share</span>
              </button>
              <button
                type="button"
                onClick={onNewProject}
                disabled={isLoadingFiles || isSavingProject}
                title="New empty project"
                className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-50 transition-colors shrink-0 cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Tab Content Area */}
          <div className="p-4 max-h-[250px] overflow-y-auto terra-scroll">
            {/* TAB 1: LAYERS */}
            {activeTab === 'layers' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Left Column: 3D Models (.slpk / .glb / .obj) */}
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-sky-400" />
                      <span>3D Scene Models (.slpk, .las, .tif DEM, .glb, .obj)</span>
                    </h3>
                  </div>

                  {modelLayers.length === 0 ? (
                    <div className="py-4 px-3 rounded-lg border border-dashed border-slate-700/80 text-center text-xs text-slate-400 flex flex-col items-center gap-2">
                      <span>No 3D models loaded. Drag &amp; drop or import an .slpk, .las point cloud, GeoTIFF DEM (.tif/.tiff), .glb, .gltf, or .obj file.</span>
                      <button
                        type="button"
                        onClick={onImportClick}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-slate-800 text-slate-200 hover:text-white transition-colors cursor-pointer"
                      >
                        <Upload className="w-3 h-3" />
                        <span>Import 3D Model</span>
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {modelLayers.map((layer) => (
                        <div
                          key={layer.id}
                          className="p-2.5 rounded-lg bg-[#151b26] border border-slate-800/90 flex flex-col gap-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <input
                                ref={(el) => {
                                  if (el) layerNameInputRefs.current.set(layer.id, el);
                                  else layerNameInputRefs.current.delete(layer.id);
                                }}
                                type="text"
                                value={layer.name}
                                onChange={(e) =>
                                  onUpdateModelLayer(layer.id, { name: e.target.value })
                                }
                                onBlur={(e) => {
                                  const trimmed = e.target.value.trim();
                                  if (!trimmed) {
                                    onUpdateModelLayer(layer.id, { name: 'Untitled Model' });
                                  } else if (trimmed !== layer.name) {
                                    onUpdateModelLayer(layer.id, { name: trimmed });
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === 'Escape') {
                                    (e.target as HTMLInputElement).blur();
                                  }
                                }}
                                aria-label="Rename 3D model layer"
                                title="Click to rename layer"
                                className="w-full px-1 -mx-1 py-0.5 rounded bg-transparent hover:bg-[#0d1117]/70 focus:bg-[#0d1117] border border-transparent hover:border-slate-700/80 focus:border-sky-500/60 outline-none text-xs font-medium text-slate-100 truncate"
                              />
                              <div className="text-[11px] text-slate-400 font-mono tabular-nums truncate">
                                {layer.format.toUpperCase()} · {layer.spatialReference.name} ·{' '}
                                {layer.format === 'las' || (layer.stats.triangleCount === 0 && layer.stats.vertexCount > 0)
                                  ? `${layer.stats.vertexCount.toLocaleString()} pts`
                                  : `${layer.stats.triangleCount.toLocaleString()} tris`}{' '}
                                · {formatFileSize(layer.stats.fileSizeBytes)}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  const input = layerNameInputRefs.current.get(layer.id);
                                  input?.focus();
                                  input?.select();
                                }}
                                title="Rename layer"
                                className="p-1.5 rounded text-slate-400 hover:text-sky-300 hover:bg-slate-800 transition-colors cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onFocusModelLayer(layer)}
                                title="Zoom to model"
                                className="p-1.5 rounded text-slate-400 hover:text-sky-300 hover:bg-slate-800 transition-colors cursor-pointer"
                              >
                                <Crosshair className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateModelLayer(layer.id, { visible: !layer.visible })
                                }
                                title={layer.visible ? 'Hide model' : 'Show model'}
                                className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                              >
                                {layer.visible ? (
                                  <Eye className="w-3.5 h-3.5 text-sky-400" />
                                ) : (
                                  <EyeOff className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => onRemoveModelLayer(layer.id)}
                                title="Remove layer"
                                className="p-1.5 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Compact Inline Layer Controls */}
                          <div className="flex items-center gap-3 text-[11px] text-slate-400 flex-wrap">
                            <label className="flex items-center gap-1.5">
                              <span>Opacity</span>
                              <input
                                type="range"
                                min={0}
                                max={1}
                                step={0.01}
                                value={layer.opacity}
                                onChange={(e) =>
                                  onUpdateModelLayer(layer.id, {
                                    opacity: Number(e.target.value),
                                  })
                                }
                                className="terra-slider w-20"
                              />
                              <span className="font-mono tabular-nums text-slate-300 w-8 text-right">
                                {Math.round(layer.opacity * 100)}%
                              </span>
                            </label>
                            <label className="flex items-center gap-1.5">
                              <span>ΔZ (m)</span>
                              <input
                                type="number"
                                step={0.5}
                                value={layer.verticalOffset}
                                onChange={(e) =>
                                  onUpdateModelLayer(layer.id, {
                                    verticalOffset: Number(e.target.value) || 0,
                                  })
                                }
                                className="w-16 px-1.5 py-0.5 rounded bg-[#0d1117] border border-slate-700 text-slate-200 font-mono tabular-nums text-[11px]"
                              />
                            </label>
                            {layer.format === 'las' ||
                            (layer.stats.triangleCount === 0 && layer.stats.vertexCount > 0) ? (
                              <label className="flex items-center gap-1.5">
                                <span>Pt Size</span>
                                <input
                                  type="range"
                                  min={1}
                                  max={10}
                                  step={0.5}
                                  value={layer.pointSize ?? 3}
                                  onChange={(e) =>
                                    onUpdateModelLayer(layer.id, {
                                      pointSize: Number(e.target.value),
                                    })
                                  }
                                  className="terra-slider w-16"
                                />
                                <span className="font-mono tabular-nums text-slate-300 w-7 text-right">
                                  {(layer.pointSize ?? 3).toFixed(1)}
                                </span>
                              </label>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateModelLayer(layer.id, { wireframe: !layer.wireframe })
                                }
                                className={`px-2 py-0.5 rounded text-[11px] transition-colors cursor-pointer ${
                                  layer.wireframe
                                    ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                                    : 'bg-slate-800/80 text-slate-300 hover:text-white'
                                }`}
                              >
                                Wireframe
                              </button>
                            )}
                          </div>

                          {/* DEM Imagery Draping Controls (RGB GeoTIFF or JPG + JGW World File) */}
                          {layer.format === 'tif' && (
                            <div className="flex items-center gap-2 pt-1 border-t border-slate-800/80 text-[11px] text-slate-300 flex-wrap">
                              <span className="inline-flex items-center gap-1 text-slate-400 shrink-0">
                                <Image className="w-3 h-3 text-emerald-400" />
                                <span>Drape</span>
                              </span>
                              <select
                                value={layer.drapedTextureId ?? ''}
                                onChange={(e) =>
                                  onAssignDemDrapeTexture(
                                    layer.id,
                                    e.target.value ? e.target.value : null,
                                  )
                                }
                                aria-label="Select draped texture for DEM layer"
                                className="flex-1 min-w-[130px] px-2 py-0.5 rounded bg-[#0d1117] border border-slate-700 text-slate-200 text-[11px] outline-none focus:border-sky-500/60"
                              >
                                <option value="">Elevation Colors (Default)</option>
                                {imageryLayers.map((img) => (
                                  <option key={img.id} value={img.id}>
                                    {img.name} ({img.format === 'jpg'
                                      ? img.hasWorldFile
                                        ? 'JPG+JGW'
                                        : 'JPG'
                                      : 'RGB TIF'})
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => onUploadDemDrapeImage(layer.id)}
                                title="Import an RGB GeoTIFF (.tif) or .jpg + .jgw world file to drape over this DEM"
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                <Upload className="w-3 h-3" />
                                <span>Load Image</span>
                              </button>
                              {layer.drapedTextureId && layer.drapedTextureMode && (
                                <span
                                  className="text-[10px] font-mono text-emerald-300/90 whitespace-nowrap"
                                  title={
                                    layer.drapedTextureMode === 'georeferenced'
                                      ? 'Aligned accurately using GeoTIFF / world-file coordinates'
                                      : 'Stretched to DEM extent (add a .jgw or GeoTIFF spatial reference for exact placement)'
                                  }
                                >
                                  {layer.drapedTextureMode === 'georeferenced'
                                    ? 'Georef'
                                    : 'Fitted'}
                                </span>
                              )}
                            </div>
                          )}

                          {layer.notes && (
                            <p className="text-[11px] text-slate-400 leading-snug">{layer.notes}</p>
                          )}
                          {layer.diagnostics && (
                            <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-slate-500 pt-0.5">
                              <span className="truncate">{layer.diagnostics}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(layer.diagnostics ?? '').catch(() => {});
                                }}
                                className="text-slate-400 hover:text-sky-300 shrink-0 cursor-pointer"
                              >
                                Copy info
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Imported Imagery Textures Library (RGB GeoTIFF & JPG+JGW) */}
                  {imageryLayers.length > 0 && (
                    <div className="flex flex-col gap-1.5 pt-1 border-t border-slate-800/80">
                      <div className="text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
                        <Image className="w-3 h-3 text-emerald-400" />
                        <span>Drape Imagery ({imageryLayers.length})</span>
                      </div>
                      <div className="flex flex-col gap-1.5">
                        {imageryLayers.map((img) => (
                          <div
                            key={img.id}
                            className="px-2.5 py-1.5 rounded-lg bg-[#151b26] border border-slate-800/90 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-medium text-slate-100 truncate">
                                {img.name}
                              </div>
                              <div className="text-[10px] text-slate-400 font-mono tabular-nums truncate">
                                {img.format === 'jpg'
                                  ? img.hasWorldFile
                                    ? 'JPG+JGW'
                                    : 'JPG'
                                  : 'RGB TIF'}{' '}
                                · {img.width}×{img.height} ·{' '}
                                {img.hasGeoref ? img.spatialReference.name : 'No world file'} ·{' '}
                                {formatFileSize(img.fileSizeBytes)}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => onRemoveImageryLayer(img.id)}
                              title="Remove imagery texture"
                              className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Right Column: KML / KMZ Elevated Linework Overlays */}
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                      <span className="inline-block w-2.5 h-0.5 bg-amber-400" aria-hidden="true" />
                      <span>KML / KMZ Elevation Linework</span>
                    </h3>
                  </div>

                  {kmlLayers.length === 0 ? (
                    <div className="py-4 px-3 rounded-lg border border-dashed border-slate-700/80 text-center text-xs text-slate-400 flex flex-col items-center gap-2">
                      <span>No KML or KMZ overlays loaded. Upload elevated linework to drape or project over your 3D models.</span>
                      <button
                        type="button"
                        onClick={onImportClick}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-slate-800 text-slate-200 hover:text-white transition-colors cursor-pointer"
                      >
                        <Upload className="w-3 h-3" />
                        <span>Import KML / KMZ</span>
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {kmlLayers.map((layer) => (
                        <div
                          key={layer.id}
                          className="p-2.5 rounded-lg bg-[#151b26] border border-slate-800/90 flex flex-col gap-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <input
                                ref={(el) => {
                                  if (el) layerNameInputRefs.current.set(layer.id, el);
                                  else layerNameInputRefs.current.delete(layer.id);
                                }}
                                type="text"
                                value={layer.name}
                                onChange={(e) =>
                                  onUpdateKmlLayer(layer.id, { name: e.target.value })
                                }
                                onBlur={(e) => {
                                  const trimmed = e.target.value.trim();
                                  if (!trimmed) {
                                    onUpdateKmlLayer(layer.id, { name: 'Untitled Overlay' });
                                  } else if (trimmed !== layer.name) {
                                    onUpdateKmlLayer(layer.id, { name: trimmed });
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === 'Escape') {
                                    (e.target as HTMLInputElement).blur();
                                  }
                                }}
                                aria-label="Rename KML or KMZ layer"
                                title="Click to rename layer"
                                className="w-full px-1 -mx-1 py-0.5 rounded bg-transparent hover:bg-[#0d1117]/70 focus:bg-[#0d1117] border border-transparent hover:border-slate-700/80 focus:border-amber-400/60 outline-none text-xs font-medium text-slate-100 truncate"
                              />
                              <div className="text-[11px] text-slate-400 font-mono tabular-nums truncate">
                                {layer.format.toUpperCase()} · {layer.features.length} feature
                                {layer.features.length === 1 ? '' : 's'} ·{' '}
                                {formatElevation(layer.bounds.minAlt, elevationUnit)} –{' '}
                                {formatElevation(layer.bounds.maxAlt, elevationUnit)} ·{' '}
                                {formatDistance(layer.totalLengthMeters, elevationUnit)}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  const input = layerNameInputRefs.current.get(layer.id);
                                  input?.focus();
                                  input?.select();
                                }}
                                title="Rename layer"
                                className="p-1.5 rounded text-slate-400 hover:text-amber-300 hover:bg-slate-800 transition-colors cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onFocusKmlLayer(layer)}
                                title="Zoom to KML overlay"
                                className="p-1.5 rounded text-slate-400 hover:text-amber-300 hover:bg-slate-800 transition-colors cursor-pointer"
                              >
                                <Crosshair className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateKmlLayer(layer.id, { visible: !layer.visible })
                                }
                                title={layer.visible ? 'Hide overlay' : 'Show overlay'}
                                className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                              >
                                {layer.visible ? (
                                  <Eye className="w-3.5 h-3.5 text-amber-400" />
                                ) : (
                                  <EyeOff className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => onRemoveKmlLayer(layer.id)}
                                title="Remove overlay"
                                className="p-1.5 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Elevation Mode, Curtains, Vertices, Datum Nudge */}
                          <div className="flex items-center gap-2.5 text-[11px] text-slate-400 flex-wrap">
                            <select
                              value={layer.altitudeModeOverride}
                              onChange={(e) =>
                                onUpdateKmlLayer(layer.id, {
                                  altitudeModeOverride: e.target.value as KmlAltitudeOverride,
                                })
                              }
                              aria-label="Altitude mode"
                              className="px-1.5 py-0.5 rounded bg-[#0d1117] border border-slate-700 text-slate-200 text-[11px] cursor-pointer"
                            >
                              <option value="file">Alt: File Default</option>
                              <option value="absolute">Alt: Absolute MSL</option>
                              <option value="relativeToGround">Alt: Relative to Model</option>
                              <option value="snapToMesh">Alt: Drape on 3D Mesh</option>
                            </select>

                            <label className="flex items-center gap-1">
                              <span>ΔZ</span>
                              <input
                                type="number"
                                step={0.5}
                                value={layer.verticalOffset}
                                onChange={(e) =>
                                  onUpdateKmlLayer(layer.id, {
                                    verticalOffset: Number(e.target.value) || 0,
                                  })
                                }
                                className="w-14 px-1.5 py-0.5 rounded bg-[#0d1117] border border-slate-700 text-slate-200 font-mono tabular-nums text-[11px]"
                              />
                            </label>

                            <button
                              type="button"
                              onClick={() =>
                                onUpdateKmlLayer(layer.id, { showCurtains: !layer.showCurtains })
                              }
                              className={`px-2 py-0.5 rounded text-[11px] transition-colors cursor-pointer ${
                                layer.showCurtains
                                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                  : 'bg-slate-800/80 text-slate-300 hover:text-white'
                              }`}
                            >
                              Curtains
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                onUpdateKmlLayer(layer.id, { showVertices: !layer.showVertices })
                              }
                              className={`px-2 py-0.5 rounded text-[11px] transition-colors cursor-pointer ${
                                layer.showVertices
                                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                  : 'bg-slate-800/80 text-slate-300 hover:text-white'
                              }`}
                            >
                              Vertices
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: CAMERA & TOOLS */}
            {activeTab === 'camera' && (
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-medium text-slate-400 mr-1">Viewpoint</span>
                    {(
                      [
                        { id: 'perspective', label: '3D Oblique' },
                        { id: 'top', label: 'Top Plan' },
                        { id: 'north', label: 'North' },
                        { id: 'east', label: 'East' },
                        { id: 'west', label: 'West' },
                        { id: 'fit', label: 'Fit Extent' },
                      ] as { id: CameraPreset; label: string }[]
                    ).map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onCameraPreset(preset.id)}
                        className="px-3 py-1.5 rounded-md text-xs font-medium bg-[#161d29] border border-slate-700/80 text-slate-200 hover:bg-slate-700/80 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={onZoomIn}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-[#161d29] border border-slate-700/80 text-slate-200 hover:bg-slate-700/80 transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Zoom In</span>
                    </button>
                    <button
                      type="button"
                      onClick={onZoomOut}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-[#161d29] border border-slate-700/80 text-slate-200 hover:bg-slate-700/80 transition-colors cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                      <span>Zoom Out</span>
                    </button>
                    <button
                      type="button"
                      onClick={onToggleGrid}
                      title="Toggle Geodetic Grid (F7)"
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                        showGrid
                          ? 'bg-sky-500/20 border-sky-500/50 text-sky-300'
                          : 'bg-[#161d29] border-slate-700/80 text-slate-300 hover:text-white'
                      }`}
                    >
                      <Grid className="w-3.5 h-3.5" />
                      <span>Geodetic Grid</span>
                    </button>
                  </div>
                </div>

                {/* Automatic Orbit Controls Row */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-800/90">
                  <div className="flex items-center gap-3 flex-wrap">
                    <button
                      type="button"
                      onClick={onToggleAutoOrbit}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        autoOrbit
                          ? 'bg-sky-500 text-slate-950 border-sky-400 hover:bg-sky-400'
                          : 'bg-[#161d29] border-slate-700/80 text-slate-200 hover:bg-slate-700/80'
                      }`}
                    >
                      <RotateCw className={`w-3.5 h-3.5 ${autoOrbit ? 'text-slate-950' : 'text-sky-400'}`} />
                      <span>{autoOrbit ? 'Auto Orbit: On' : 'Auto Orbit'}</span>
                    </button>

                    <label className="flex items-center gap-2.5 text-xs text-slate-300">
                      <span className="text-slate-400 whitespace-nowrap">Orbit Speed</span>
                      <input
                        type="range"
                        min={2}
                        max={60}
                        step={1}
                        value={autoOrbitSpeed}
                        onChange={(e) => onAutoOrbitSpeedChange(Number(e.target.value))}
                        aria-label="Automatic orbit speed in degrees per second"
                        className="terra-slider w-32 sm:w-40"
                      />
                      <span className="font-mono tabular-nums text-sky-300 w-11 text-right">
                        {autoOrbitSpeed}°/s
                      </span>
                    </label>

                    <button
                      type="button"
                      onClick={onToggleAutoOrbitReverse}
                      title="Toggle orbit direction between Clockwise and Counter-Clockwise"
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-[#161d29] border border-slate-700/80 text-slate-300 hover:text-white hover:bg-slate-700/80 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {autoOrbitReverse ? (
                        <RotateCcw className="w-3.5 h-3.5 text-sky-400" />
                      ) : (
                        <RotateCw className="w-3.5 h-3.5 text-sky-400" />
                      )}
                      <span>{autoOrbitReverse ? 'CCW' : 'CW'}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onCameraPreset('fit')}
                    className="flex items-center gap-1.5 text-xs text-sky-400 hover:text-sky-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>Reframe All Layers</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-2.5 border-t border-slate-800/70 text-xs text-slate-400">
                  <span>Left-drag: Orbit on Highlighted Point</span>
                  <span className="text-slate-700" aria-hidden="true">·</span>
                  <span>Middle-drag: Pan 3D View</span>
                  <span className="text-slate-700" aria-hidden="true">·</span>
                  <span>Right-drag / Wheel: Infinite Zoom to Point</span>
                  <span className="text-slate-700" aria-hidden="true">·</span>
                  <span>Key H: Toggle HUD</span>
                </div>
              </div>
            )}

            {/* TAB: 3D GEOMETRY (POINTS, LINES, POLYGONS WITH LABELS & MEASUREMENTS) */}
            {activeTab === 'geometry' && (() => {
              const canFinishDraft =
                (geometryDrawTool === 'line' && draftGeometryVertices.length >= 2) ||
                (geometryDrawTool === 'polygon' && draftGeometryVertices.length >= 3);

              const formatPointCoords = (pt: GeoPoint) => {
                if (activeCrs.kind === 'stateplane') {
                  const sp = wgs84ToStatePlane(pt, activeCrs.zoneId, activeCrs.unit);
                  if (sp) {
                    const uTag = activeCrs.unit === 'us-ft' ? 'ftUS' : 'm';
                    return `E ${sp.easting.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}, N ${sp.northing.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${uTag}`;
                  }
                }
                return `${formatLat(pt.lat)}, ${formatLon(pt.lon)}`;
              };

              return (
                <div className="flex flex-col gap-3">
                  {/* Drawing Tools Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => onSelectGeometryTool('point')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          geometryDrawTool === 'point'
                            ? 'bg-rose-500 text-white border-rose-400 hover:bg-rose-400'
                            : 'bg-[#161d29] border-slate-700/80 text-slate-200 hover:bg-slate-700/80'
                        }`}
                      >
                        <MapPin className={`w-3.5 h-3.5 ${geometryDrawTool === 'point' ? 'text-white' : 'text-rose-400'}`} />
                        <span>{geometryDrawTool === 'point' ? 'Placing Points...' : 'Add Point'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onSelectGeometryTool('line')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          geometryDrawTool === 'line'
                            ? 'bg-sky-500 text-slate-950 border-sky-400 hover:bg-sky-400'
                            : 'bg-[#161d29] border-slate-700/80 text-slate-200 hover:bg-slate-700/80'
                        }`}
                      >
                        <Spline className={`w-3.5 h-3.5 ${geometryDrawTool === 'line' ? 'text-slate-950' : 'text-sky-400'}`} />
                        <span>{geometryDrawTool === 'line' ? 'Drawing Line...' : 'Draw Line'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onSelectGeometryTool('polygon')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          geometryDrawTool === 'polygon'
                            ? 'bg-emerald-500 text-slate-950 border-emerald-400 hover:bg-emerald-400'
                            : 'bg-[#161d29] border-slate-700/80 text-slate-200 hover:bg-slate-700/80'
                        }`}
                      >
                        <Pentagon className={`w-3.5 h-3.5 ${geometryDrawTool === 'polygon' ? 'text-slate-950' : 'text-emerald-400'}`} />
                        <span>{geometryDrawTool === 'polygon' ? 'Drawing Polygon...' : 'Draw Polygon'}</span>
                      </button>

                      {draftGeometryVertices.length > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={onUndoGeometryVertex}
                            title="Undo last vertex"
                            className="p-1.5 rounded-md bg-[#161d29] border border-slate-700/80 text-slate-300 hover:text-white hover:bg-slate-700/80 transition-colors cursor-pointer"
                          >
                            <Undo2 className="w-3.5 h-3.5" />
                          </button>
                          {canFinishDraft && (
                            <button
                              type="button"
                              onClick={onFinishGeometryDraft}
                              className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold bg-emerald-400 text-slate-950 hover:bg-emerald-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Finish</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={onCancelGeometryDraft}
                            className="px-2 py-1.5 rounded-md text-xs text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer"
                          >
                            Cancel
                          </button>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-3 text-xs">
                      <span className="text-[11px] text-slate-400 hidden sm:inline">
                        Click color swatch to change color · Double-click or Enter finishes lines &amp; polygons
                      </span>
                      {geometryFeatures.length > 0 && (
                        <button
                          type="button"
                          onClick={onClearAllGeometry}
                          className="text-xs text-slate-400 hover:text-rose-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Clear All ({geometryFeatures.length})
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Geometry Feature Cards with Inline Name Labels & Live Measurements */}
                  {geometryFeatures.length === 0 ? (
                    <div className="py-5 px-4 rounded-lg border border-dashed border-slate-700/80 text-center text-xs text-slate-400">
                      Choose <span className="text-slate-200 font-medium">Add Point</span>,{' '}
                      <span className="text-slate-200 font-medium">Draw Line</span>, or{' '}
                      <span className="text-slate-200 font-medium">Draw Polygon</span> and click on the 3D model to place labeled geometry with real-time coordinates, lengths, slopes, perimeters, and areas.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-2 max-h-[190px] overflow-y-auto pr-1">
                      {geometryFeatures.map((feat) => {
                        const isHi = highlightedGeometryId === feat.id;
                        const m = feat.measurements;
                        return (
                          <div
                            key={feat.id}
                            onMouseEnter={() => onHighlightGeometry(feat.id)}
                            onMouseLeave={() => onHighlightGeometry(null)}
                            className={`p-2.5 rounded-lg border flex flex-col gap-1.5 transition-colors ${
                              isHi
                                ? 'bg-[#1a2232] border-sky-400/60'
                                : 'bg-[#141a25] border-slate-800/90 hover:border-slate-700'
                            }`}
                          >
                            {/* Top Row: Color Swatch, Type Icon, Editable Name Input, Actions */}
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0 flex-1">
                                <button
                                  type="button"
                                  onClick={() => onCycleGeometryColor(feat.id)}
                                  title="Click to cycle color"
                                  className="w-3 h-3 rounded-full shrink-0 border border-white/30 cursor-pointer"
                                  style={{ backgroundColor: feat.color }}
                                />
                                {feat.kind === 'point' ? (
                                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                ) : feat.kind === 'line' ? (
                                  <Spline className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                ) : (
                                  <Pentagon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                )}
                                <input
                                  ref={(el) => {
                                    if (el) geometryInputRefs.current.set(feat.id, el);
                                    else geometryInputRefs.current.delete(feat.id);
                                  }}
                                  type="text"
                                  value={feat.name}
                                  onChange={(e) => onRenameGeometry(feat.id, e.target.value)}
                                  onFocus={() => onHighlightGeometry(feat.id)}
                                  placeholder="Feature label..."
                                  aria-label={`Name for ${feat.kind}`}
                                  className="min-w-0 flex-1 px-2 py-0.5 rounded bg-[#0c1118] border border-slate-700/80 focus:border-sky-400/70 outline-none text-xs font-medium text-slate-100"
                                />
                              </div>

                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => onFocusGeometry(feat)}
                                  title="Zoom to feature"
                                  className="p-1 rounded text-slate-400 hover:text-sky-300 hover:bg-slate-800 transition-colors cursor-pointer"
                                >
                                  <Crosshair className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onToggleGeometryVisibility(feat.id)}
                                  title={feat.visible ? 'Hide feature' : 'Show feature'}
                                  className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                                >
                                  {feat.visible ? (
                                    <Eye className="w-3.5 h-3.5 text-sky-400" />
                                  ) : (
                                    <EyeOff className="w-3.5 h-3.5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onRemoveGeometry(feat.id)}
                                  title="Delete feature"
                                  className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {/* Bottom Row: Live Measurements */}
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono tabular-nums text-slate-300 pl-5">
                              {feat.kind === 'point' && feat.vertices[0] && (
                                <>
                                  <span className="text-slate-300">
                                    {formatPointCoords(feat.vertices[0].geo)}
                                  </span>
                                  <span className="text-slate-600" aria-hidden="true">·</span>
                                  <span className="text-sky-300">
                                    Z {formatElevation(feat.vertices[0].geo.alt, elevationUnit)}
                                  </span>
                                </>
                              )}

                              {feat.kind === 'line' && (
                                <>
                                  <span className="text-sky-300 font-medium">
                                    2D {formatDistance(m.horizontalLengthMeters, elevationUnit)}
                                  </span>
                                  <span className="text-slate-600" aria-hidden="true">·</span>
                                  <span className="text-teal-300">
                                    3D {formatDistance(m.slopeLengthMeters, elevationUnit)}
                                  </span>
                                  <span className="text-slate-600" aria-hidden="true">·</span>
                                  <span className="text-amber-300">
                                    ΔZ {m.deltaElevationMeters >= 0 ? '+' : ''}
                                    {formatElevation(m.deltaElevationMeters, elevationUnit)}
                                  </span>
                                  <span className="text-slate-600" aria-hidden="true">·</span>
                                  <span>
                                    Grade {m.avgSlopePercent >= 0 ? '+' : ''}
                                    {m.avgSlopePercent.toFixed(1)}%
                                  </span>
                                  {m.bearingDeg !== undefined && (
                                    <>
                                      <span className="text-slate-600" aria-hidden="true">·</span>
                                      <span className="text-slate-400">
                                        Az {m.bearingDeg.toFixed(1)}°
                                      </span>
                                    </>
                                  )}
                                </>
                              )}

                              {feat.kind === 'polygon' && (
                                <>
                                  <span className="text-emerald-300 font-medium">
                                    Area {formatArea(m.area2DSqMeters, elevationUnit)}
                                  </span>
                                  <span className="text-slate-600" aria-hidden="true">·</span>
                                  <span className="text-teal-300">
                                    3D Area {formatArea(m.area3DSqMeters, elevationUnit)}
                                  </span>
                                  <span className="text-slate-600" aria-hidden="true">·</span>
                                  <span>
                                    Perim {formatDistance(m.perimeter2DMeters, elevationUnit)}
                                  </span>
                                  <span className="text-slate-600" aria-hidden="true">·</span>
                                  <span className="text-slate-400">
                                    Z {formatElevation(m.minElevationMeters, elevationUnit)}–
                                    {formatElevation(m.maxElevationMeters, elevationUnit)}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* TAB: 3D ELEVATION PROFILE & PDF / PNG / JPG EXPORT */}
            {activeTab === 'profile' && (
              <div className="flex flex-col gap-2.5">
                {/* Profile Drawing & Export Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={onToggleProfileDrawMode}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        profileDrawMode
                          ? 'bg-teal-400 text-slate-950 hover:bg-teal-300'
                          : 'bg-sky-500 text-slate-950 hover:bg-sky-400'
                      }`}
                    >
                      <PenTool className="w-3.5 h-3.5" />
                      <span>{profileDrawMode ? 'Done Drawing' : 'Draw Profile'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={onGenerateCenterProfile}
                      title="Generate an instant West-to-East elevation cross-section across the loaded 3D model"
                      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-[#161d29] border border-slate-700/80 text-slate-200 hover:bg-slate-700/80 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Activity className="w-3.5 h-3.5 text-teal-400" />
                      <span>Quick Slice</span>
                    </button>

                    <button
                      type="button"
                      onClick={onToggleProfilePointMode}
                      disabled={!profileData}
                      title="Click on the 3D profile or on the elevation chart to place a named callout point"
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${
                        profilePointMode
                          ? 'bg-rose-500 text-white border-rose-400 hover:bg-rose-400'
                          : 'bg-[#161d29] border-slate-700/80 text-slate-200 hover:bg-slate-700/80'
                      }`}
                    >
                      <MapPin className={`w-3.5 h-3.5 ${profilePointMode ? 'text-white' : 'text-rose-400'}`} />
                      <span>{profilePointMode ? 'Placing Points...' : 'Place Point'}</span>
                    </button>

                    <select
                      value={profileSampleCount}
                      onChange={(e) => onProfileSampleCountChange(Number(e.target.value))}
                      aria-label="Profile sampling resolution"
                      title="Number of elevation sample stations along the profile"
                      className="px-2 py-1.5 rounded-md bg-[#161d29] border border-slate-700/80 text-slate-200 text-xs font-mono cursor-pointer"
                    >
                      <option value={100}>100 pts</option>
                      <option value={200}>200 pts</option>
                      <option value={400}>400 pts</option>
                    </select>

                    {profileVertexCount > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={onUndoProfilePoint}
                          title="Undo last profile point"
                          className="p-1.5 rounded-md bg-[#161d29] border border-slate-700/80 text-slate-300 hover:text-white hover:bg-slate-700/80 transition-colors cursor-pointer"
                        >
                          <Undo2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={onClearProfile}
                          title="Clear profile"
                          className="px-2 py-1.5 rounded-md text-xs text-slate-400 hover:text-rose-400 hover:bg-slate-800/80 transition-colors cursor-pointer"
                        >
                          Clear
                        </button>
                      </>
                    )}
                  </div>

                  {/* Right: Title, Export Theme & PDF / PNG / JPG Buttons */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <input
                      type="text"
                      value={profileTitle}
                      onChange={(e) => onProfileTitleChange(e.target.value)}
                      placeholder="Profile title..."
                      aria-label="Profile report title"
                      className="w-40 px-2 py-1.5 rounded-md bg-[#0d1117] border border-slate-700/80 focus:border-teal-400/60 outline-none text-xs text-slate-100"
                    />

                    <select
                      value={profileExportTheme}
                      onChange={(e) =>
                        onProfileExportThemeChange(e.target.value as ProfileExportTheme)
                      }
                      aria-label="Export sheet theme"
                      className="px-2 py-1.5 rounded-md bg-[#161d29] border border-slate-700/80 text-slate-200 text-xs cursor-pointer"
                    >
                      <option value="light">Print (Light)</option>
                      <option value="dark">Dark Sheet</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => onExportProfile('pdf')}
                      disabled={!profileData}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold bg-amber-400 text-slate-950 hover:bg-amber-300 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <FileDown className="w-3.5 h-3.5" />
                      <span>PDF</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onExportProfile('png')}
                      disabled={!profileData}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-[#161d29] border border-slate-700/80 text-slate-100 hover:bg-slate-700/80 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Image className="w-3.5 h-3.5 text-teal-400" />
                      <span>PNG</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onExportProfile('jpg')}
                      disabled={!profileData}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-[#161d29] border border-slate-700/80 text-slate-100 hover:bg-slate-700/80 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Image className="w-3.5 h-3.5 text-sky-400" />
                      <span>JPG</span>
                    </button>
                  </div>
                </div>

                {/* Live Interactive Elevation Profile Graph */}
                {profileData ? (
                  <>
                    <ProfileChart
                      profile={profileData}
                      unit={elevationUnit}
                      activeCrs={activeCrs}
                      annotations={profileAnnotations}
                      highlightedPointId={highlightedProfilePointId}
                      onHoverSample={onProfileHoverSample}
                      onPlacePoint={onPlaceProfilePoint}
                      onSelectPoint={onSelectProfilePoint}
                      onHoverPoint={onHighlightProfilePoint}
                    />

                    {/* Named Profile Points List (editable inline, printed with labels in PDF/PNG/JPG) */}
                    {profileAnnotations.length > 0 && (
                      <div className="flex flex-col gap-1.5 pt-1 border-t border-slate-800/80">
                        <div className="flex items-center justify-between text-[11px] px-0.5">
                          <span className="text-slate-300 font-medium flex items-center gap-1.5">
                            <MapPin className="w-3 h-3 text-rose-400" />
                            <span>
                              Labeled Profile Points ({profileAnnotations.length}) — included on PDF/PNG/JPG printouts
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={onClearProfilePoints}
                            className="text-slate-400 hover:text-rose-400 transition-colors cursor-pointer"
                          >
                            Clear Points
                          </button>
                        </div>

                        <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-1">
                          {profileAnnotations.map((pt, idx) => {
                            const isHi = highlightedProfilePointId === pt.id;
                            return (
                              <div
                                key={pt.id}
                                onMouseEnter={() => onHighlightProfilePoint(pt.id)}
                                onMouseLeave={() => onHighlightProfilePoint(null)}
                                className={`flex items-center gap-1.5 px-2 py-1 rounded-md border text-[11px] transition-colors ${
                                  isHi
                                    ? 'bg-[#1a1f2e] border-rose-400/70'
                                    : 'bg-[#121722] border-slate-800/90 hover:border-slate-700'
                                }`}
                              >
                                <span className="font-mono text-[10px] font-semibold text-rose-400 shrink-0">
                                  #{idx + 1}
                                </span>
                                <input
                                  ref={(el) => {
                                    if (el) pointInputRefs.current.set(pt.id, el);
                                    else pointInputRefs.current.delete(pt.id);
                                  }}
                                  type="text"
                                  value={pt.name}
                                  onChange={(e) => onRenameProfilePoint(pt.id, e.target.value)}
                                  onFocus={() => onHighlightProfilePoint(pt.id)}
                                  placeholder="Point name..."
                                  aria-label={`Name for profile point ${idx + 1}`}
                                  className="w-28 px-1.5 py-0.5 rounded bg-[#0c1118] border border-slate-700/80 focus:border-rose-400/70 outline-none text-[11px] text-slate-100"
                                />
                                <span className="font-mono tabular-nums text-[10px] text-slate-400 whitespace-nowrap">
                                  {formatDistance(pt.distance, elevationUnit)} ·{' '}
                                  {formatElevation(pt.elevation, elevationUnit)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => onRemoveProfilePoint(pt.id)}
                                  title="Remove point"
                                  aria-label={`Remove ${pt.name}`}
                                  className="p-0.5 text-slate-500 hover:text-rose-400 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="py-5 px-4 rounded-lg border border-dashed border-slate-700/80 text-center text-xs text-slate-400">
                    {profileVertexCount === 1
                      ? 'Start point A placed on the 3D model — click a second point (or continue clicking along a polyline) to generate the elevation profile.'
                      : 'Click Draw Profile and pick 2 or more points across your 3D model — or click Quick Slice for an instant cross-section — to inspect elevations and export to PDF, PNG, or JPG.'}
                  </div>
                )}
              </div>
            )}

            {/* TAB 3: VIDEO KEYFRAME PLANNER & EXPORTER */}
            {activeTab === 'video' && (() => {
              const totalDuration = getCameraPathDuration(cameraKeyframes, cameraPathLoop);
              const isExporting = Boolean(videoExportProgress?.active);
              const canAnimate = cameraKeyframes.length >= 2;
              const formatSec = (s: number) => {
                const clamped = Math.max(0, s);
                const mins = Math.floor(clamped / 60);
                const secs = clamped % 60;
                return `${String(mins).padStart(2, '0')}:${secs.toFixed(1).padStart(4, '0')}`;
              };

              return (
                <div className="flex flex-col gap-3">
                  {/* Action & Export Controls Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={onAddKeyframe}
                        disabled={isExporting}
                        title="Capture current camera position as a keyframe (Key K)"
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>Add Keyframe</span>
                      </button>

                      <button
                        type="button"
                        onClick={onAutoOrbitKeyframes}
                        disabled={isExporting}
                        title="Generate a 4-keyframe 360° orbit path around the current scene"
                        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-[#161d29] border border-slate-700/80 text-slate-200 hover:bg-slate-700/80 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <RotateCw className="w-3.5 h-3.5 text-sky-400" />
                        <span>Auto Orbit</span>
                      </button>

                      <button
                        type="button"
                        onClick={onTogglePreviewPlay}
                        disabled={!canAnimate || isExporting}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${
                          isPreviewPlaying
                            ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                            : 'bg-[#161d29] border-slate-700/80 text-slate-200 hover:bg-slate-700/80'
                        }`}
                      >
                        {isPreviewPlaying ? (
                          <Pause className="w-3.5 h-3.5" />
                        ) : (
                          <Play className="w-3.5 h-3.5" />
                        )}
                        <span>{isPreviewPlaying ? 'Pause' : 'Preview'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={onToggleCameraPath}
                        disabled={isExporting}
                        title="Show or hide the 3D camera flight spline in the viewport"
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          showCameraPath
                            ? 'bg-sky-500/20 border-sky-500/50 text-sky-300'
                            : 'bg-[#161d29] border-slate-700/80 text-slate-300 hover:text-white'
                        }`}
                      >
                        <Route className="w-3.5 h-3.5" />
                        <span>3D Path</span>
                      </button>

                      {cameraKeyframes.length > 0 && !isExporting && (
                        <button
                          type="button"
                          onClick={onClearKeyframes}
                          title="Clear all keyframes"
                          className="px-2 py-1.5 rounded-md text-xs text-slate-400 hover:text-rose-400 hover:bg-slate-800/80 transition-colors cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>

                    {/* Right: Path Settings & Export Button */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <select
                        value={cameraInterpolation}
                        onChange={(e) =>
                          onCameraInterpolationChange(e.target.value as CameraInterpolationMode)
                        }
                        disabled={isExporting}
                        aria-label="Camera interpolation mode"
                        className="px-2 py-1.5 rounded-md bg-[#161d29] border border-slate-700/80 text-slate-200 text-xs cursor-pointer"
                      >
                        <option value="smooth">Smooth Spline</option>
                        <option value="linear">Linear Eased</option>
                      </select>

                      <button
                        type="button"
                        onClick={onToggleCameraPathLoop}
                        disabled={isExporting}
                        title="Loop smoothly back to Keyframe #1"
                        className={`flex items-center gap-1 px-2 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                          cameraPathLoop
                            ? 'bg-sky-500/20 border-sky-500/50 text-sky-300'
                            : 'bg-[#161d29] border-slate-700/80 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <Repeat className="w-3.5 h-3.5" />
                        <span>Loop</span>
                      </button>

                      <select
                        value={videoResolution}
                        onChange={(e) =>
                          onVideoResolutionChange(e.target.value as '720p' | '1080p' | 'viewport')
                        }
                        disabled={isExporting}
                        aria-label="Export resolution"
                        className="px-2 py-1.5 rounded-md bg-[#161d29] border border-slate-700/80 text-slate-200 text-xs cursor-pointer"
                      >
                        <option value="720p">720p HD</option>
                        <option value="1080p">1080p FHD</option>
                        <option value="viewport">Viewport</option>
                      </select>

                      <select
                        value={videoFps}
                        onChange={(e) => onVideoFpsChange(Number(e.target.value))}
                        disabled={isExporting}
                        aria-label="Export frame rate"
                        className="px-2 py-1.5 rounded-md bg-[#161d29] border border-slate-700/80 text-slate-200 text-xs font-mono cursor-pointer"
                      >
                        <option value={24}>24 fps</option>
                        <option value={30}>30 fps</option>
                        <option value={60}>60 fps</option>
                      </select>

                      {isExporting ? (
                        <button
                          type="button"
                          onClick={onCancelVideoExport}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-rose-500/20 border border-rose-500/60 text-rose-200 hover:bg-rose-500/30 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Square className="w-3 h-3" />
                          <span>Cancel</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={onStartVideoExport}
                          disabled={!canAnimate}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-amber-400 text-slate-950 hover:bg-amber-300 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Film className="w-3.5 h-3.5" />
                          <span>Export Video</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Timing Mode, Overall Video Duration & Interactive Timeline Scrubber */}
                  {isExporting && videoExportProgress ? (
                    <div className="px-3 py-2 rounded-lg bg-[#151b26] border border-sky-500/40 flex flex-col gap-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-sky-300 font-medium">
                          {videoExportProgress.statusText}
                        </span>
                        <span className="font-mono tabular-nums text-slate-200">
                          {videoExportProgress.percent}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-sky-400 transition-all duration-150"
                          style={{ width: `${videoExportProgress.percent}%` }}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-3 px-3 py-1.5 rounded-lg bg-[#151b26] border border-slate-800">
                      {/* Timing Mode Switch: Even Split vs Manual per-segment */}
                      <div className="flex items-center gap-1 bg-[#0d1117] p-0.5 rounded-md border border-slate-800 shrink-0">
                        <button
                          type="button"
                          onClick={() => onVideoTimingModeChange('even')}
                          className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                            videoTimingMode === 'even'
                              ? 'bg-sky-500/20 text-sky-300'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          Even Split
                        </button>
                        <button
                          type="button"
                          onClick={() => onVideoTimingModeChange('manual')}
                          className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                            videoTimingMode === 'manual'
                              ? 'bg-sky-500/20 text-sky-300'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          Manual
                        </button>
                      </div>

                      {videoTimingMode === 'even' ? (
                        <label
                          className="flex items-center gap-1.5 text-[11px] text-slate-300 shrink-0"
                          title="Total video length in seconds, split evenly across all keyframes"
                        >
                          <span className="text-slate-400">Video Length</span>
                          <input
                            type="number"
                            min={1}
                            max={600}
                            step={1}
                            value={overallVideoDuration}
                            onChange={(e) =>
                              onOverallVideoDurationChange(Number(e.target.value) || 1)
                            }
                            className="w-16 px-1.5 py-0.5 rounded bg-[#0d1117] border border-slate-700 text-slate-100 font-mono tabular-nums text-[11px]"
                          />
                          <span className="text-slate-400">s</span>
                          {canAnimate && (
                            <span className="text-slate-500 font-mono tabular-nums hidden sm:inline">
                              (
                              {(
                                totalDuration /
                                Math.max(
                                  1,
                                  cameraPathLoop
                                    ? cameraKeyframes.length
                                    : cameraKeyframes.length - 1,
                                )
                              ).toFixed(2)}
                              s / leg)
                            </span>
                          )}
                        </label>
                      ) : (
                        <span className="text-[11px] text-slate-400 shrink-0">
                          Custom per-keyframe timing
                        </span>
                      )}

                      {canAnimate && (
                        <div className="flex items-center gap-2.5 flex-1 min-w-[180px]">
                          <span className="text-[11px] font-mono tabular-nums text-sky-300 whitespace-nowrap shrink-0">
                            {formatSec(previewTimeSec)}
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={totalDuration}
                            step={0.05}
                            value={Math.min(previewTimeSec, totalDuration)}
                            onChange={(e) => onScrubPreviewTime(Number(e.target.value))}
                            aria-label="Scrub camera flythrough timeline"
                            className="terra-slider flex-1"
                          />
                          <span className="text-[11px] font-mono tabular-nums text-slate-400 whitespace-nowrap shrink-0">
                            {formatSec(totalDuration)}
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Keyframe Cards Strip */}
                  {cameraKeyframes.length === 0 ? (
                    <div className="py-5 px-4 rounded-lg border border-dashed border-slate-700/80 text-center text-xs text-slate-400">
                      Position the 3D camera where you want the flythrough to start and click{' '}
                      <span className="text-sky-300 font-medium">Add Keyframe</span> (or press{' '}
                      <span className="font-mono text-slate-200">K</span>). Add 2 or more keyframes to interpolate smoothly and export a video.
                    </div>
                  ) : (
                    <div className="flex items-stretch gap-2.5 overflow-x-auto pb-1 terra-scroll">
                      {cameraKeyframes.map((kf, idx) => {
                        const showDuration =
                          idx < cameraKeyframes.length - 1 || cameraPathLoop;
                        return (
                          <div
                            key={kf.id}
                            className="shrink-0 w-[212px] rounded-lg bg-[#151b26] border border-slate-800/90 p-2 flex flex-col gap-1.5"
                          >
                            {/* Clickable Thumbnail to Jump Camera */}
                            <button
                              type="button"
                              onClick={() => onJumpToKeyframe(kf)}
                              disabled={isExporting}
                              title="Click to jump camera & layer opacities to this keyframe"
                              className="relative w-full h-[80px] rounded bg-[#0c1118] border border-slate-800 overflow-hidden group cursor-pointer"
                            >
                              {kf.thumbnail ? (
                                <img
                                  src={kf.thumbnail}
                                  alt={kf.label}
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-[11px] font-mono text-slate-500">
                                  Camera #{idx + 1}
                                </div>
                              )}
                              <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-[#0d1118]/90 text-[10px] font-mono font-semibold text-sky-300">
                                #{idx + 1}
                              </span>
                            </button>

                            {/* Editable Shot Label */}
                            <input
                              type="text"
                              value={kf.label}
                              disabled={isExporting}
                              onChange={(e) =>
                                onUpdateKeyframeMeta(kf.id, { label: e.target.value })
                              }
                              aria-label={`Keyframe ${idx + 1} label`}
                              className="w-full px-1.5 py-0.5 rounded bg-[#0d1117] border border-slate-800 focus:border-sky-500/60 outline-none text-xs text-slate-100 truncate"
                            />

                            {/* Segment Duration & Reorder/Update/Delete Actions */}
                            <div className="flex items-center justify-between gap-1 text-[11px] text-slate-400">
                              {showDuration ? (
                                videoTimingMode === 'manual' ? (
                                  <label
                                    className="flex items-center gap-1"
                                    title="Seconds to fly from this keyframe to the next"
                                  >
                                    <span>→</span>
                                    <input
                                      type="number"
                                      min={0.1}
                                      max={120}
                                      step={0.5}
                                      disabled={isExporting}
                                      value={Number(kf.durationToNext.toFixed(2))}
                                      onChange={(e) =>
                                        onUpdateKeyframeMeta(kf.id, {
                                          durationToNext: Math.max(0.1, Number(e.target.value) || 0.5),
                                        })
                                      }
                                      className="w-12 px-1 py-0.5 rounded bg-[#0d1117] border border-slate-700 text-slate-200 font-mono tabular-nums text-[11px]"
                                    />
                                    <span>s</span>
                                  </label>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => onVideoTimingModeChange('manual')}
                                    disabled={isExporting}
                                    title="Evenly split from total video length — click to switch to Manual timing"
                                    className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#0d1117] border border-slate-800 hover:border-sky-500/50 text-sky-300/90 font-mono tabular-nums text-[11px] transition-colors cursor-pointer"
                                  >
                                    <span>→ {kf.durationToNext.toFixed(2)}s</span>
                                  </button>
                                )
                              ) : (
                                <span className="text-[10px] text-slate-500 font-mono">End</span>
                              )}

                              <div className="flex items-center gap-0.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => onUpdateKeyframePose(kf.id)}
                                  disabled={isExporting}
                                  title="Update keyframe with current camera view & layer opacities"
                                  className="p-1 rounded text-slate-400 hover:text-sky-300 hover:bg-slate-800 transition-colors cursor-pointer"
                                >
                                  <RefreshCw className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onMoveKeyframe(idx, -1)}
                                  disabled={isExporting || idx === 0}
                                  title="Move earlier"
                                  className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-30 transition-colors cursor-pointer"
                                >
                                  <ChevronLeft className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onMoveKeyframe(idx, 1)}
                                  disabled={isExporting || idx === cameraKeyframes.length - 1}
                                  title="Move later"
                                  className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-30 transition-colors cursor-pointer"
                                >
                                  <ChevronRight className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onRemoveKeyframe(kf.id)}
                                  disabled={isExporting}
                                  title="Delete keyframe"
                                  className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>

                            {/* Keyframed Layer Opacity Sliders */}
                            {modelLayers.length > 0 && (
                              <div className="pt-1.5 border-t border-slate-800/80 flex flex-col gap-1">
                                <div className="text-[10px] text-slate-500 flex items-center justify-between">
                                  <span>Layer Opacity</span>
                                </div>
                                {modelLayers.map((layer) => {
                                  const kfOpacity =
                                    kf.layerOpacities && typeof kf.layerOpacities[layer.id] === 'number'
                                      ? kf.layerOpacities[layer.id]
                                      : layer.opacity;
                                  return (
                                    <label
                                      key={layer.id}
                                      title={`${layer.name} opacity at ${kf.label}`}
                                      className="flex items-center gap-1.5 text-[10px] text-slate-400"
                                    >
                                      <span className="truncate max-w-[68px] shrink-0 text-slate-300">
                                        {layer.name}
                                      </span>
                                      <input
                                        type="range"
                                        min={0}
                                        max={1}
                                        step={0.01}
                                        disabled={isExporting}
                                        value={kfOpacity}
                                        onChange={(e) =>
                                          onUpdateKeyframeLayerOpacity(
                                            kf.id,
                                            layer.id,
                                            Number(e.target.value),
                                          )
                                        }
                                        className="terra-slider flex-1 min-w-[44px]"
                                      />
                                      <span className="font-mono tabular-nums text-sky-300 w-7 text-right shrink-0">
                                        {Math.round(kfOpacity * 100)}%
                                      </span>
                                    </label>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* TAB: GEOLOCATION & CRS (WGS84 + All 50-State US State Plane NAD83 & NAD27) */}
            {activeTab === 'geolocation' && (() => {
              const filteredZones =
                activeCrs.kind === 'stateplane'
                  ? US_STATE_PLANE_ZONES.filter(
                      (z) => z.state === activeCrs.state && z.datum === activeCrs.datum,
                    )
                  : [];
              const spUnitLabel =
                activeCrs.kind === 'stateplane'
                  ? activeCrs.unit === 'us-ft'
                    ? 'ftUS'
                    : 'm'
                  : 'm';

              return (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {/* Left Column: Coordinate Reference System & US State Plane Selector */}
                  <div className="flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold text-slate-200">
                        Coordinate System (CRS)
                      </h3>
                      <div className="flex items-center gap-1 bg-[#161c27] p-0.5 rounded-md border border-slate-800">
                        <button
                          type="button"
                          onClick={() => onActiveCrsChange({ kind: 'wgs84' })}
                          className={`px-2.5 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                            activeCrs.kind === 'wgs84'
                              ? 'bg-sky-500/20 text-sky-300'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          WGS84
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (activeCrs.kind !== 'stateplane') {
                              handleSelectStatePlaneMode('NAD83');
                            }
                          }}
                          className={`px-2.5 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                            activeCrs.kind === 'stateplane'
                              ? 'bg-sky-500/20 text-sky-300'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          US State Plane
                        </button>
                      </div>
                    </div>

                    {activeCrs.kind === 'stateplane' ? (
                      <div className="p-2.5 rounded-lg bg-[#151b26] border border-slate-800 flex flex-col gap-2.5">
                        {/* Datum (NAD83 / NAD27) & Linear Units (Metric / US Survey Feet) */}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] text-slate-400">Datum</span>
                            <div className="flex items-center gap-0.5 bg-[#0d1117] p-0.5 rounded border border-slate-800">
                              {(['NAD83', 'NAD27'] as StatePlaneDatum[]).map((d) => (
                                <button
                                  key={d}
                                  type="button"
                                  onClick={() => handleStatePlaneDatumChange(d)}
                                  className={`px-2 py-0.5 text-[11px] font-mono font-medium rounded transition-colors cursor-pointer ${
                                    activeCrs.datum === d
                                      ? 'bg-slate-700 text-white'
                                      : 'text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  {d}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] text-slate-400">Units</span>
                            <div className="flex items-center gap-0.5 bg-[#0d1117] p-0.5 rounded border border-slate-800">
                              {(
                                [
                                  { id: 'm', label: 'Meters' },
                                  { id: 'us-ft', label: 'US Feet' },
                                ] as { id: StatePlaneUnit; label: string }[]
                              ).map((u) => (
                                <button
                                  key={u.id}
                                  type="button"
                                  onClick={() => handleStatePlaneUnitChange(u.id)}
                                  className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                                    activeCrs.unit === u.id
                                      ? 'bg-slate-700 text-white'
                                      : 'text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  {u.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        {/* State & Zone Dropdowns */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <label className="flex flex-col gap-1 text-[11px] text-slate-400">
                            <span>US State ({US_STATE_NAMES.length} regions)</span>
                            <select
                              value={activeCrs.state}
                              onChange={(e) => handleStatePlaneStateChange(e.target.value)}
                              aria-label="US State Plane State"
                              className="px-2 py-1.5 rounded bg-[#0d1117] border border-slate-700 text-slate-100 text-xs cursor-pointer"
                            >
                              {US_STATE_NAMES.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          </label>

                          <label className="flex flex-col gap-1 text-[11px] text-slate-400">
                            <span>State Plane Zone ({activeCrs.datum})</span>
                            <select
                              value={activeCrs.zoneId}
                              onChange={(e) =>
                                onActiveCrsChange({ ...activeCrs, zoneId: e.target.value })
                              }
                              aria-label="US State Plane Zone"
                              className="px-2 py-1.5 rounded bg-[#0d1117] border border-slate-700 text-slate-100 text-xs cursor-pointer"
                            >
                              {filteredZones.map((z) => {
                                const code = getStatePlaneEpsg(z, activeCrs.unit);
                                return (
                                  <option key={z.id} value={z.id}>
                                    {z.zoneName}
                                    {code ? ` (EPSG:${code})` : ''}
                                  </option>
                                );
                              })}
                            </select>
                          </label>
                        </div>

                        {/* Active Projection Summary & Auto-Detect Button */}
                        <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
                          <span className="font-mono text-sky-300/90 truncate">
                            {formatActiveCrsLabel(activeCrs)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleSelectStatePlaneMode(activeCrs.datum)}
                            className="text-sky-400 hover:text-sky-300 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Auto-Detect Zone
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="p-3 rounded-lg bg-[#151b26] border border-slate-800 flex flex-col gap-2">
                        <div className="text-xs font-mono text-sky-300">
                          WGS 84 Geographic (EPSG:4326)
                        </div>
                        <p className="text-xs text-slate-400 leading-relaxed">
                          Coordinates are projected in 64-bit ECEF double precision to East-North-Up meters relative to the scene origin. Switch to US State Plane for live NAD83 or NAD27 Easting/Northing readouts across all 50 US states in meters or US Survey Feet.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Right Column: Scene Origin Editor + Display Units & Vertical Exaggeration */}
                  <div className="flex flex-col gap-3">
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-semibold text-slate-200">
                          {activeCrs.kind === 'stateplane'
                            ? `Scene Origin (${activeCrs.datum} · ${spUnitLabel})`
                            : 'Scene Origin (WGS84 / EPSG:4326)'}
                        </h3>
                        {modelLayers[0] && (
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateWorldOrigin(modelLayers[0].origin);
                              syncDraftsFromOrigin(modelLayers[0].origin);
                            }}
                            className="text-[11px] text-sky-400 hover:text-sky-300 cursor-pointer"
                          >
                            Sync to Primary Model
                          </button>
                        )}
                      </div>

                      {activeCrs.kind === 'stateplane' ? (
                        <div className="grid grid-cols-3 gap-2">
                          <label className="flex flex-col gap-1 text-[11px] text-slate-400">
                            <span>Easting ({spUnitLabel})</span>
                            <input
                              type="text"
                              value={originEastDraft}
                              onChange={(e) => setOriginEastDraft(e.target.value)}
                              className="px-2 py-1 rounded bg-[#0d1117] border border-slate-700 text-slate-100 font-mono tabular-nums text-xs"
                            />
                          </label>
                          <label className="flex flex-col gap-1 text-[11px] text-slate-400">
                            <span>Northing ({spUnitLabel})</span>
                            <input
                              type="text"
                              value={originNorthDraft}
                              onChange={(e) => setOriginNorthDraft(e.target.value)}
                              className="px-2 py-1 rounded bg-[#0d1117] border border-slate-700 text-slate-100 font-mono tabular-nums text-xs"
                            />
                          </label>
                          <label className="flex flex-col gap-1 text-[11px] text-slate-400">
                            <span>Elev ({spUnitLabel})</span>
                            <input
                              type="text"
                              value={originSpElevDraft}
                              onChange={(e) => setOriginSpElevDraft(e.target.value)}
                              className="px-2 py-1 rounded bg-[#0d1117] border border-slate-700 text-slate-100 font-mono tabular-nums text-xs"
                            />
                          </label>
                        </div>
                      ) : (
                        <div className="grid grid-cols-3 gap-2">
                          <label className="flex flex-col gap-1 text-[11px] text-slate-400">
                            <span>Latitude (°)</span>
                            <input
                              type="text"
                              value={originLatDraft}
                              onChange={(e) => setOriginLatDraft(e.target.value)}
                              className="px-2 py-1 rounded bg-[#0d1117] border border-slate-700 text-slate-100 font-mono tabular-nums text-xs"
                            />
                          </label>
                          <label className="flex flex-col gap-1 text-[11px] text-slate-400">
                            <span>Longitude (°)</span>
                            <input
                              type="text"
                              value={originLonDraft}
                              onChange={(e) => setOriginLonDraft(e.target.value)}
                              className="px-2 py-1 rounded bg-[#0d1117] border border-slate-700 text-slate-100 font-mono tabular-nums text-xs"
                            />
                          </label>
                          <label className="flex flex-col gap-1 text-[11px] text-slate-400">
                            <span>Base Elev (m)</span>
                            <input
                              type="text"
                              value={originAltDraft}
                              onChange={(e) => setOriginAltDraft(e.target.value)}
                              className="px-2 py-1 rounded bg-[#0d1117] border border-slate-700 text-slate-100 font-mono tabular-nums text-xs"
                            />
                          </label>
                        </div>
                      )}

                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={handleApplyOrigin}
                          className="px-3 py-1 rounded-md text-xs font-medium bg-sky-500 text-slate-950 hover:bg-sky-400 transition-colors cursor-pointer"
                        >
                          Apply World Origin
                        </button>

                        <div className="flex items-center gap-1 bg-[#161c27] p-0.5 rounded-md border border-slate-800">
                          {(['m', 'ft'] as ElevationUnit[]).map((u) => (
                            <button
                              key={u}
                              type="button"
                              onClick={() => {
                                onElevationUnitChange(u);
                                if (activeCrs.kind === 'stateplane') {
                                  onActiveCrsChange({
                                    ...activeCrs,
                                    unit: u === 'ft' ? 'us-ft' : 'm',
                                  });
                                }
                              }}
                              className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                                elevationUnit === u
                                  ? 'bg-slate-700 text-white'
                                  : 'text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              {u === 'm' ? 'Meters' : 'US Feet'}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="px-3 py-2 rounded-lg bg-[#151b26] border border-slate-800 flex flex-col gap-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-300">Vertical Exaggeration</span>
                        <span className="font-mono tabular-nums text-sky-300">
                          {verticalExaggeration.toFixed(1)}×
                        </span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={4}
                        step={0.1}
                        value={verticalExaggeration}
                        onChange={(e) => onVerticalExaggerationChange(Number(e.target.value))}
                        className="terra-slider w-full"
                      />
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
