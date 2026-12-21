import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Upload, X } from 'lucide-react';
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
  KmlLayerMeta,
  MeasurementResult,
  ModelLayerMeta,
  ProfilePointAnnotation,
  ProfileSamplePoint,
  SceneGeometryFeature,
  VideoExportProgress,
  VideoTimingMode,
} from './types/geospatial';
import { GeospatialViewport, type GeospatialViewportHandle } from './components/GeospatialViewport';
import { BottomControlDock } from './components/BottomControlDock';
import { ShareSceneModal } from './components/ShareSceneModal';
import { parseSlpkFile } from './parsers/slpkParser';
import { inspectTiffKind, parseDemTiffFile } from './parsers/demTiffParser';
import { isLasFileName, parseLasPointCloudFile } from './parsers/lasParser';
import {
  applyImageryDrapeToDem,
  attachWorldFileToImagery,
  doesImageryOverlapDem,
  getFileStem,
  isJpgFileName,
  isPrjFileName,
  isWorldFileName,
  parseJpgWithWorldFile,
  parseRgbTiffImagery,
  type ParsedImageryAsset,
} from './parsers/imageryDrapeParser';
import { parseKmlOrKmzFile } from './parsers/kmlParser';
import { parseStandard3DModel } from './parsers/modelLoader';
import { disposeObject3D } from './scene/kmlSceneBuilder';
import { getCameraPathDuration } from './scene/cameraPath';
import { sampleProfileAtDistance } from './scene/profileSampler';
import {
  computeGeometryMeasurements,
  cycleGeometryColor,
  pickDefaultGeometryColor,
} from './scene/geometryBuilder';
import {
  exportProfileToImage,
  exportProfileToPdf,
  type ProfileExportTheme,
} from './scene/profileExporter';
import {
  deserializeProjectFromZip,
  isProjectFileName,
  sanitizeProjectFilename,
  serializeProjectToZip,
  type ImagerySourceAsset,
  type ModelSourceAsset,
} from './scene/projectSerializer';
import {
  exportWebOptimizedSharePackage,
  fetchRemoteSceneArchive,
  normalizeDirectSceneUrl,
  type WebShareQualityPreset,
} from './scene/webShareExporter';
import { formatActiveCrsLabel, formatFileSize, formatLat, formatLon } from './geospatial/geoMath';

interface ToastMessage {
  kind: 'info' | 'error';
  text: string;
}

export default function App() {
  const viewportRef = useRef<GeospatialViewportHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const drapeFileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingDrapeDemIdRef = useRef<string | null>(null);
  const projectFileInputRef = useRef<HTMLInputElement | null>(null);
  const modelObjectsRef = useRef<Map<string, THREE.Group>>(new Map());
  const modelSourcesRef = useRef<Map<string, ModelSourceAsset>>(new Map());
  const imageryAssetsRef = useRef<Map<string, ParsedImageryAsset>>(new Map());
  const imagerySourcesRef = useRef<Map<string, ImagerySourceAsset>>(new Map());

  const [projectName, setProjectName] = useState('Untitled Project');
  const [isSavingProject, setIsSavingProject] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [isExportingWebShare, setIsExportingWebShare] = useState(false);
  const [webShareStatus, setWebShareStatus] = useState('');
  const [lastWebShareSummary, setLastWebShareSummary] = useState<{
    fileName: string;
    sizeBytes: number;
  } | null>(null);
  const [remoteSceneLoad, setRemoteSceneLoad] = useState<{
    active: boolean;
    url: string;
    loadedBytes: number;
    totalBytes: number | null;
    error: string | null;
  } | null>(null);
  const [worldOrigin, setWorldOrigin] = useState<GeoPoint>({ lat: 0, lon: 0, alt: 0 });
  const [modelLayers, setModelLayers] = useState<ModelLayerMeta[]>([]);
  const [imageryLayers, setImageryLayers] = useState<ImageryTextureMeta[]>([]);
  const [kmlLayers, setKmlLayers] = useState<KmlLayerMeta[]>([]);

  const [activeTab, setActiveTab] = useState<DockTab>('layers');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [cursorGeo, setCursorGeo] = useState<CursorGeoReadout | null>(null);
  const [azimuthDeg, setAzimuthDeg] = useState(322);
  const [elevationUnit, setElevationUnit] = useState<ElevationUnit>('m');
  const [activeCrs, setActiveCrs] = useState<ActiveCrsConfig>({ kind: 'wgs84' });
  const [verticalExaggeration, setVerticalExaggeration] = useState(1.0);
  const [showGrid, setShowGrid] = useState(true);
  const [autoOrbit, setAutoOrbit] = useState(false);
  const [autoOrbitSpeed, setAutoOrbitSpeed] = useState(15);
  const [autoOrbitReverse, setAutoOrbitReverse] = useState(false);

  const [measureMode, setMeasureMode] = useState(false);
  const [measurement, setMeasurement] = useState<MeasurementResult | null>(null);
  const [pendingMeasurePoint, setPendingMeasurePoint] = useState<GeoPoint | null>(null);

  // 3D Geometry (Points, Lines, Polygons with Labels & Measurements)
  const [geometryDrawTool, setGeometryDrawTool] = useState<GeometryDrawTool>('none');
  const [geometryFeatures, setGeometryFeatures] = useState<SceneGeometryFeature[]>([]);
  const [draftGeometryVertices, setDraftGeometryVertices] = useState<GeometryVertex[]>([]);
  const [highlightedGeometryId, setHighlightedGeometryId] = useState<string | null>(null);
  const [focusGeometryId, setFocusGeometryId] = useState<string | null>(null);

  // 3D Elevation Profile State
  const [profileDrawMode, setProfileDrawMode] = useState(false);
  const [profilePointMode, setProfilePointMode] = useState(false);
  const [profileVertexCount, setProfileVertexCount] = useState(0);
  const [profileData, setProfileData] = useState<ElevationProfileData | null>(null);
  const [profileAnnotations, setProfileAnnotations] = useState<ProfilePointAnnotation[]>([]);
  const [highlightedProfilePointId, setHighlightedProfilePointId] = useState<string | null>(null);
  const [focusProfilePointId, setFocusProfilePointId] = useState<string | null>(null);
  const [profileTitle, setProfileTitle] = useState('3D Elevation Profile');
  const [profileSampleCount, setProfileSampleCount] = useState(200);
  const [profileExportTheme, setProfileExportTheme] = useState<ProfileExportTheme>('light');

  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // Camera Keyframes & Video Export State
  const [cameraKeyframes, setCameraKeyframes] = useState<CameraKeyframe[]>([]);
  const [showCameraPath, setShowCameraPath] = useState(true);
  const [cameraInterpolation, setCameraInterpolation] =
    useState<CameraInterpolationMode>('smooth');
  const [cameraPathLoop, setCameraPathLoop] = useState(false);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const [previewTimeSec, setPreviewTimeSec] = useState(0);
  const [videoResolution, setVideoResolution] = useState<'720p' | '1080p' | 'viewport'>('1080p');
  const [videoFps, setVideoFps] = useState(30);
  const [videoTimingMode, setVideoTimingMode] = useState<VideoTimingMode>('even');
  const [overallVideoDuration, setOverallVideoDuration] = useState(12);
  const [videoExportProgress, setVideoExportProgress] = useState<VideoExportProgress | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const previewTimeRef = useRef(0);
  previewTimeRef.current = previewTimeSec;

  // Apply even-split timing dynamically when in 'even' mode, or preserve manual per-keyframe timings
  const effectiveKeyframes = useMemo<CameraKeyframe[]>(() => {
    if (videoTimingMode !== 'even' || cameraKeyframes.length < 2) {
      return cameraKeyframes;
    }
    const segCount = cameraPathLoop ? cameraKeyframes.length : cameraKeyframes.length - 1;
    const splitSec = Math.max(0.05, Math.max(1, overallVideoDuration) / Math.max(1, segCount));
    return cameraKeyframes.map((kf) => ({ ...kf, durationToNext: splitSec }));
  }, [cameraKeyframes, videoTimingMode, overallVideoDuration, cameraPathLoop]);

  const showToast = useCallback((kind: 'info' | 'error', text: string) => {
    setToast({ kind, text });
  }, []);

  // Auto-dismiss informational toasts after 5.5s
  useEffect(() => {
    if (!toast || toast.kind === 'error') return;
    const t = window.setTimeout(() => setToast(null), 5500);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Real-time preview playback loop for interpolated camera keyframes
  useEffect(() => {
    if (!isPreviewPlaying) return;
    const totalDuration = getCameraPathDuration(effectiveKeyframes, cameraPathLoop);
    if (effectiveKeyframes.length < 2 || totalDuration <= 0) {
      setIsPreviewPlaying(false);
      return;
    }

    let rafId = 0;
    let lastTs = performance.now();
    let currentT = previewTimeRef.current >= totalDuration ? 0 : previewTimeRef.current;

    const tick = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;
      currentT += dt;

      if (currentT >= totalDuration) {
        if (cameraPathLoop) {
          currentT = currentT % totalDuration;
        } else {
          currentT = totalDuration;
          viewportRef.current?.applyCameraPathTime(
            effectiveKeyframes,
            currentT,
            cameraInterpolation,
            false,
          );
          setPreviewTimeSec(currentT);
          setIsPreviewPlaying(false);
          return;
        }
      }

      viewportRef.current?.applyCameraPathTime(
        effectiveKeyframes,
        currentT,
        cameraInterpolation,
        cameraPathLoop,
      );
      setPreviewTimeSec(currentT);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPreviewPlaying, effectiveKeyframes, cameraInterpolation, cameraPathLoop]);

  const handleAddKeyframe = useCallback(() => {
    if (videoExportProgress?.active) return;
    const captured = viewportRef.current?.captureCurrentCamera();
    if (!captured) return;
    const layerOpacities = Object.fromEntries(modelLayers.map((m) => [m.id, m.opacity]));
    setIsPreviewPlaying(false);
    setCameraKeyframes((prev) => [
      ...prev,
      {
        id: `kf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label: `Shot ${prev.length + 1}`,
        position: captured.position,
        target: captured.target,
        fov: captured.fov,
        durationToNext: 3.0,
        layerOpacities,
        thumbnail: captured.thumbnail,
      },
    ]);
  }, [modelLayers, videoExportProgress]);

  // Keyboard shortcuts: Ctrl/Cmd+S saves project, F7 toggles Geodetic Grid, 'H' toggles HUD, 'K' captures keyframe on Video tab, 'Enter' finishes geometry, 'Escape' cancels active tool
  const saveProjectHandlerRef = useRef<() => void>(() => {});
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's') {
        ev.preventDefault();
        saveProjectHandlerRef.current();
        return;
      }
      if (ev.key === 'F7') {
        ev.preventDefault();
        setShowGrid((prev) => !prev);
        return;
      }
      const target = ev.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (ev.key === 'h' || ev.key === 'H') {
        setDockCollapsed((prev) => !prev);
      } else if ((ev.key === 'k' || ev.key === 'K') && activeTab === 'video') {
        handleAddKeyframe();
      } else if (ev.key === 'Enter') {
        if (
          (geometryDrawTool === 'line' && draftGeometryVertices.length >= 2) ||
          (geometryDrawTool === 'polygon' && draftGeometryVertices.length >= 3)
        ) {
          ev.preventDefault();
          const kind = geometryDrawTool;
          const verts = draftGeometryVertices;
          const id = `geom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          setGeometryFeatures((prev) => {
            const countOfKind = prev.filter((f) => f.kind === kind).length + 1;
            const labelPrefix = kind === 'polygon' ? 'Polygon' : 'Line';
            const feat: SceneGeometryFeature = {
              id,
              kind,
              name: `${labelPrefix} ${countOfKind}`,
              color: pickDefaultGeometryColor(kind, countOfKind - 1),
              visible: true,
              vertices: verts,
              measurements: computeGeometryMeasurements(kind, verts),
            };
            return [...prev, feat];
          });
          setDraftGeometryVertices([]);
          setGeometryDrawTool('none');
          setHighlightedGeometryId(id);
          setFocusGeometryId(id);
        }
      } else if (ev.key === 'Escape') {
        if (measureMode) setMeasureMode(false);
        if (profileDrawMode) setProfileDrawMode(false);
        if (profilePointMode) setProfilePointMode(false);
        if (geometryDrawTool !== 'none') {
          setGeometryDrawTool('none');
          setDraftGeometryVertices([]);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    measureMode,
    profileDrawMode,
    profilePointMode,
    geometryDrawTool,
    draftGeometryVertices,
    activeTab,
    handleAddKeyframe,
  ]);

  // Load a complete .tvw project archive (layers, geometry, profile, keyframes, CRS, camera)
  const loadProjectFromBytes = useCallback(
    async (fileName: string, bytes: Uint8Array) => {
      setIsLoadingFiles(true);
      setIsPreviewPlaying(false);
      setAutoOrbit(false);
      setMeasureMode(false);
      setProfileDrawMode(false);
      setProfilePointMode(false);
      setGeometryDrawTool('none');
      setDraftGeometryVertices([]);

      try {
        const { project, modelAssets, imageryAssets } = await deserializeProjectFromZip(bytes);

        // Detach shared draped textures and dispose existing 3D model scene graphs & imagery before loading project
        for (const obj of modelObjectsRef.current.values()) {
          applyImageryDrapeToDem(obj, null);
          disposeObject3D(obj);
        }
        modelObjectsRef.current.clear();
        modelSourcesRef.current.clear();

        for (const imgAsset of imageryAssetsRef.current.values()) {
          imgAsset.texture.dispose();
        }
        imageryAssetsRef.current.clear();
        imagerySourcesRef.current.clear();

        const restoredModels: ModelLayerMeta[] = [];
        const restoredImagery: ImageryTextureMeta[] = [];
        const modelWarnings: string[] = [];

        // Restore imagery textures first so DEM layers can immediately re-drape their assigned texture
        for (const imgEntry of project.imageryLayers ?? []) {
          const imgBytes = imageryAssets.get(imgEntry.meta.id);
          if (!imgBytes) {
            modelWarnings.push(`Missing imagery data for "${imgEntry.meta.name}".`);
            continue;
          }
          try {
            const parsedImg =
              imgEntry.meta.format === 'jpg' || isJpgFileName(imgEntry.sourceFileName)
                ? await parseJpgWithWorldFile(
                    imgEntry.sourceFileName,
                    imgBytes,
                    imgEntry.worldFileText,
                    imgEntry.worldFileName,
                    imgEntry.prjText,
                  )
                : await parseRgbTiffImagery(
                    imgEntry.sourceFileName,
                    imgBytes,
                    imgEntry.worldFileText,
                    imgEntry.worldFileName,
                    imgEntry.prjText,
                  );
            const restoredImgMeta: ImageryTextureMeta = {
              ...parsedImg.meta,
              id: imgEntry.meta.id,
              name: imgEntry.meta.name,
            };
            const stampedAsset: ParsedImageryAsset = { ...parsedImg, meta: restoredImgMeta };
            imageryAssetsRef.current.set(restoredImgMeta.id, stampedAsset);
            imagerySourcesRef.current.set(restoredImgMeta.id, {
              fileName: imgEntry.sourceFileName,
              bytes: imgBytes,
              worldFileName: imgEntry.worldFileName,
              worldFileText: imgEntry.worldFileText,
              prjText: imgEntry.prjText,
            });
            restoredImagery.push(restoredImgMeta);
          } catch (err) {
            modelWarnings.push(
              `${imgEntry.meta.name}: ${err instanceof Error ? err.message : 'failed to restore imagery.'}`,
            );
          }
        }

        for (const entry of project.models ?? []) {
          const assetBytes = modelAssets.get(entry.meta.id);
          if (!assetBytes) {
            modelWarnings.push(`Missing asset data for "${entry.meta.name}".`);
            continue;
          }
          const lower = entry.sourceFileName.toLowerCase();
          try {
            if (lower.endsWith('.slpk') || entry.meta.format === 'slpk') {
              const { result } = await parseSlpkFile(
                entry.sourceFileName,
                assetBytes,
                project.worldOrigin,
              );
              const restoredMeta: ModelLayerMeta = {
                ...result.meta,
                id: entry.meta.id,
                name: entry.meta.name,
                visible: entry.meta.visible,
                opacity: entry.meta.opacity,
                verticalOffset: entry.meta.verticalOffset,
                wireframe: entry.meta.wireframe,
              };
              modelObjectsRef.current.set(restoredMeta.id, result.group);
              modelSourcesRef.current.set(restoredMeta.id, {
                fileName: entry.sourceFileName,
                bytes: assetBytes,
              });
              restoredModels.push(restoredMeta);
            } else if (
              lower.endsWith('.tif') ||
              lower.endsWith('.tiff') ||
              entry.meta.format === 'tif'
            ) {
              const { result } = await parseDemTiffFile(
                entry.sourceFileName,
                assetBytes,
                project.worldOrigin,
              );
              let drapedId: string | null = null;
              let drapedMode: 'georeferenced' | 'stretched' | null = null;
              if (entry.meta.drapedTextureId) {
                const imgAsset = imageryAssetsRef.current.get(entry.meta.drapedTextureId);
                if (imgAsset) {
                  const drapeRes = applyImageryDrapeToDem(result.group, imgAsset);
                  drapedId = entry.meta.drapedTextureId;
                  drapedMode = drapeRes.mode;
                }
              }
              const restoredMeta: ModelLayerMeta = {
                ...result.meta,
                id: entry.meta.id,
                name: entry.meta.name,
                visible: entry.meta.visible,
                opacity: entry.meta.opacity,
                verticalOffset: entry.meta.verticalOffset,
                wireframe: entry.meta.wireframe,
                drapedTextureId: drapedId,
                drapedTextureMode: drapedMode,
                stats: {
                  ...result.meta.stats,
                  textured: Boolean(drapedId),
                },
              };
              modelObjectsRef.current.set(restoredMeta.id, result.group);
              modelSourcesRef.current.set(restoredMeta.id, {
                fileName: entry.sourceFileName,
                bytes: assetBytes,
              });
              restoredModels.push(restoredMeta);
            } else if (lower.endsWith('.las') || entry.meta.format === 'las') {
              const { result } = await parseLasPointCloudFile(
                entry.sourceFileName,
                assetBytes,
                project.worldOrigin,
              );
              const restoredMeta: ModelLayerMeta = {
                ...result.meta,
                id: entry.meta.id,
                name: entry.meta.name,
                visible: entry.meta.visible,
                opacity: entry.meta.opacity,
                verticalOffset: entry.meta.verticalOffset,
                wireframe: false,
                pointSize: entry.meta.pointSize ?? result.meta.pointSize,
              };
              modelObjectsRef.current.set(restoredMeta.id, result.group);
              modelSourcesRef.current.set(restoredMeta.id, {
                fileName: entry.sourceFileName,
                bytes: assetBytes,
              });
              restoredModels.push(restoredMeta);
            } else {
              const parsed = await parseStandard3DModel(
                entry.sourceFileName,
                assetBytes,
                project.worldOrigin,
              );
              const restoredMeta: ModelLayerMeta = {
                ...parsed.meta,
                id: entry.meta.id,
                name: entry.meta.name,
                visible: entry.meta.visible,
                opacity: entry.meta.opacity,
                verticalOffset: entry.meta.verticalOffset,
                wireframe: entry.meta.wireframe,
                pointSize: entry.meta.pointSize ?? parsed.meta.pointSize,
                origin: entry.meta.origin ?? parsed.meta.origin,
                spatialReference: entry.meta.spatialReference ?? parsed.meta.spatialReference,
                notes: entry.meta.notes ?? parsed.meta.notes,
              };
              modelObjectsRef.current.set(restoredMeta.id, parsed.group);
              modelSourcesRef.current.set(restoredMeta.id, {
                fileName: entry.sourceFileName,
                bytes: assetBytes,
              });
              restoredModels.push(restoredMeta);
            }
          } catch (err) {
            modelWarnings.push(
              `${entry.meta.name}: ${err instanceof Error ? err.message : 'failed to restore.'}`,
            );
          }
        }

        const fallbackName = fileName.replace(/\.(tvw|terraslpk)$/i, '') || 'Untitled Project';
        const restoredName = project.projectName?.trim() || fallbackName;
        const restoredKmls = project.kmlLayers ?? [];
        const restoredGeometry = project.geometryFeatures ?? [];
        const restoredKeyframes = project.video?.keyframes ?? [];

        setProjectName(restoredName);
        setWorldOrigin(project.worldOrigin ?? { lat: 0, lon: 0, alt: 0 });
        setActiveCrs(project.activeCrs ?? { kind: 'wgs84' });
        setElevationUnit(project.elevationUnit ?? 'm');
        setVerticalExaggeration(project.verticalExaggeration ?? 1.0);
        setShowGrid(project.showGrid ?? true);
        setAutoOrbitSpeed(project.autoOrbitSpeed ?? 15);
        setAutoOrbitReverse(project.autoOrbitReverse ?? false);

        setModelLayers(restoredModels);
        setImageryLayers(restoredImagery);
        setKmlLayers(restoredKmls);
        setGeometryFeatures(restoredGeometry);
        setHighlightedGeometryId(null);
        setFocusGeometryId(null);

        setCameraKeyframes(restoredKeyframes);
        setShowCameraPath(project.video?.showCameraPath ?? true);
        setCameraInterpolation(project.video?.interpolation ?? 'smooth');
        setCameraPathLoop(project.video?.loop ?? false);
        setVideoTimingMode(project.video?.timingMode ?? 'even');
        setOverallVideoDuration(project.video?.overallDuration ?? 12);
        setVideoResolution(project.video?.resolution ?? '1080p');
        setVideoFps(project.video?.fps ?? 30);
        setPreviewTimeSec(0);

        setProfileTitle(project.profile?.title ?? '3D Elevation Profile');
        setProfileSampleCount(project.profile?.sampleCount ?? 200);
        setProfileExportTheme(project.profile?.exportTheme ?? 'light');
        setHighlightedProfilePointId(null);
        setFocusProfilePointId(null);
        viewportRef.current?.clearMeasurement();

        // Wait for React to commit restored models into Three.js modelsRoot before rebuilding profile & camera
        window.setTimeout(() => {
          if (project.profile && project.profile.vertices.length >= 2) {
            viewportRef.current?.setProfileVertices(project.profile.vertices);
            setProfileAnnotations(project.profile.annotations ?? []);
          } else {
            viewportRef.current?.clearProfile();
            setProfileAnnotations([]);
          }

          if (project.camera) {
            viewportRef.current?.setCameraPose(
              project.camera.position,
              project.camera.target,
              project.camera.fov,
            );
          } else if (restoredModels.length > 0) {
            viewportRef.current?.focusModelById(restoredModels[0].id);
          } else if (restoredKmls.length > 0) {
            viewportRef.current?.focusBounds(restoredKmls[0].bounds);
          }
        }, 140);

        const parts: string[] = [];
        if (restoredModels.length > 0) {
          parts.push(`${restoredModels.length} model${restoredModels.length === 1 ? '' : 's'}`);
        }
        if (restoredKmls.length > 0) {
          parts.push(`${restoredKmls.length} KML overlay${restoredKmls.length === 1 ? '' : 's'}`);
        }
        if (restoredGeometry.length > 0) {
          parts.push(`${restoredGeometry.length} geometry`);
        }
        if (project.profile && project.profile.vertices.length >= 2) {
          parts.push('3D profile');
        }
        if (restoredKeyframes.length > 0) {
          parts.push(`${restoredKeyframes.length} keyframe${restoredKeyframes.length === 1 ? '' : 's'}`);
        }

        if (modelWarnings.length > 0) {
          showToast(
            'error',
            `Opened "${restoredName}" with warnings: ${modelWarnings.join(' ')}`,
          );
        } else {
          showToast(
            'info',
            `Opened project "${restoredName}"${parts.length > 0 ? ` (${parts.join(', ')})` : ''}.`,
          );
        }
        setActiveTab('layers');
        setDockCollapsed(false);
      } catch (err) {
        showToast(
          'error',
          err instanceof Error ? err.message : 'Failed to open TerraView project file.',
        );
      } finally {
        setIsLoadingFiles(false);
      }
    },
    [showToast],
  );

  // Save current workspace into a self-contained .tvw project archive
  const handleSaveProject = useCallback(async () => {
    if (isSavingProject || videoExportProgress?.active) return;
    setIsSavingProject(true);
    try {
      const cam = viewportRef.current?.captureCurrentCamera();
      const profileVerts = viewportRef.current?.getProfileVertices() ?? [];

      const zipBytes = await serializeProjectToZip({
        projectName,
        worldOrigin,
        activeCrs,
        elevationUnit,
        verticalExaggeration,
        showGrid,
        autoOrbitSpeed,
        autoOrbitReverse,
        camera: cam
          ? { position: cam.position, target: cam.target, fov: cam.fov }
          : null,
        modelLayers,
        modelSources: modelSourcesRef.current,
        imageryLayers,
        imagerySources: imagerySourcesRef.current,
        kmlLayers,
        geometryFeatures,
        profile:
          profileVerts.length >= 2
            ? {
                title: profileTitle,
                sampleCount: profileSampleCount,
                exportTheme: profileExportTheme,
                vertices: profileVerts,
                annotations: profileAnnotations,
              }
            : null,
        video: {
          keyframes: cameraKeyframes,
          showCameraPath,
          interpolation: cameraInterpolation,
          loop: cameraPathLoop,
          timingMode: videoTimingMode,
          overallDuration: overallVideoDuration,
          resolution: videoResolution,
          fps: videoFps,
        },
      });

      const defaultFileName = sanitizeProjectFilename(projectName);

      if (window.desktopAPI?.saveProjectDialog) {
        const savedPath = await window.desktopAPI.saveProjectDialog(defaultFileName, zipBytes);
        if (!savedPath) {
          return;
        }
        const savedBase = savedPath.split(/[/\\]/).pop() ?? defaultFileName;
        showToast(
          'info',
          `Saved project ${savedBase} (${(zipBytes.byteLength / (1024 * 1024)).toFixed(2)} MB).`,
        );
      } else {
        const copy = new Uint8Array(zipBytes.byteLength);
        copy.set(zipBytes);
        const blob = new Blob([copy], { type: 'application/zip' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = defaultFileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.setTimeout(() => URL.revokeObjectURL(url), 4000);
        showToast(
          'info',
          `Saved project ${defaultFileName} (${(zipBytes.byteLength / (1024 * 1024)).toFixed(2)} MB).`,
        );
      }
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Failed to save TerraView project file.',
      );
    } finally {
      setIsSavingProject(false);
    }
  }, [
    isSavingProject,
    videoExportProgress?.active,
    projectName,
    worldOrigin,
    activeCrs,
    elevationUnit,
    verticalExaggeration,
    showGrid,
    autoOrbitSpeed,
    autoOrbitReverse,
    modelLayers,
    imageryLayers,
    kmlLayers,
    geometryFeatures,
    profileTitle,
    profileSampleCount,
    profileExportTheme,
    profileAnnotations,
    cameraKeyframes,
    showCameraPath,
    cameraInterpolation,
    cameraPathLoop,
    videoTimingMode,
    overallVideoDuration,
    videoResolution,
    videoFps,
    showToast,
  ]);
  saveProjectHandlerRef.current = handleSaveProject;

  // Export compact Web-Optimized Share Package (.tvw) with baked GLBs & compressed JPEG textures
  const handleExportWebShare = useCallback(
    async (preset: WebShareQualityPreset, visibleOnly: boolean) => {
      if (isExportingWebShare || videoExportProgress?.active) return;
      setIsExportingWebShare(true);
      setWebShareStatus('Preparing scene...');
      try {
        const cam = viewportRef.current?.captureCurrentCamera();
        const profileVerts = viewportRef.current?.getProfileVertices() ?? [];

        const result = await exportWebOptimizedSharePackage({
          projectName,
          preset,
          visibleModelsOnly: visibleOnly,
          worldOrigin,
          activeCrs,
          elevationUnit,
          verticalExaggeration,
          showGrid,
          autoOrbitSpeed,
          autoOrbitReverse,
          camera: cam
            ? { position: cam.position, target: cam.target, fov: cam.fov }
            : null,
          modelLayers,
          modelObjects: modelObjectsRef.current,
          kmlLayers,
          geometryFeatures,
          profile:
            profileVerts.length >= 2
              ? {
                  title: profileTitle,
                  sampleCount: profileSampleCount,
                  exportTheme: profileExportTheme,
                  vertices: profileVerts,
                  annotations: profileAnnotations,
                }
              : null,
          video: {
            keyframes: cameraKeyframes,
            showCameraPath,
            interpolation: cameraInterpolation,
            loop: cameraPathLoop,
            timingMode: videoTimingMode,
            overallDuration: overallVideoDuration,
            resolution: videoResolution,
            fps: videoFps,
          },
          onProgress: (status) => setWebShareStatus(status),
        });

        if (window.desktopAPI?.saveProjectDialog) {
          const savedPath = await window.desktopAPI.saveProjectDialog(result.fileName, result.bytes);
          if (!savedPath) return;
          const savedBase = savedPath.split(/[/\\]/).pop() ?? result.fileName;
          setLastWebShareSummary({ fileName: savedBase, sizeBytes: result.bytes.byteLength });
          showToast(
            'info',
            `Exported Web Share package ${savedBase} (${formatFileSize(result.bytes.byteLength)}).`,
          );
        } else {
          const copy = new Uint8Array(result.bytes.byteLength);
          copy.set(result.bytes);
          const blob = new Blob([copy], { type: 'application/zip' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = result.fileName;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          window.setTimeout(() => URL.revokeObjectURL(url), 4000);
          setLastWebShareSummary({ fileName: result.fileName, sizeBytes: result.bytes.byteLength });
          showToast(
            'info',
            `Exported Web Share package ${result.fileName} (${formatFileSize(result.bytes.byteLength)}).`,
          );
        }
      } catch (err) {
        showToast(
          'error',
          err instanceof Error ? err.message : 'Failed to export Web Share package.',
        );
      } finally {
        setIsExportingWebShare(false);
        setWebShareStatus('');
      }
    },
    [
      isExportingWebShare,
      videoExportProgress?.active,
      projectName,
      worldOrigin,
      activeCrs,
      elevationUnit,
      verticalExaggeration,
      showGrid,
      autoOrbitSpeed,
      autoOrbitReverse,
      modelLayers,
      kmlLayers,
      geometryFeatures,
      profileTitle,
      profileSampleCount,
      profileExportTheme,
      profileAnnotations,
      cameraKeyframes,
      showCameraPath,
      cameraInterpolation,
      cameraPathLoop,
      videoTimingMode,
      overallVideoDuration,
      videoResolution,
      videoFps,
      showToast,
    ],
  );

  // Stream and open a remote .tvw scene from a URL (used by ?scene=... share links and Test Load)
  const loadRemoteSceneFromUrl = useCallback(
    async (rawUrl: string) => {
      const normalized = normalizeDirectSceneUrl(rawUrl);
      if (!normalized) return;
      setRemoteSceneLoad({
        active: true,
        url: normalized,
        loadedBytes: 0,
        totalBytes: null,
        error: null,
      });
      try {
        const { fileName, bytes } = await fetchRemoteSceneArchive(
          normalized,
          (loadedBytes, totalBytes) => {
            setRemoteSceneLoad((prev) =>
              prev ? { ...prev, loadedBytes, totalBytes } : prev,
            );
          },
        );
        setRemoteSceneLoad(null);
        await loadProjectFromBytes(fileName, bytes);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to download shared scene.';
        setRemoteSceneLoad({
          active: false,
          url: normalized,
          loadedBytes: 0,
          totalBytes: null,
          error: msg,
        });
      }
    },
    [loadProjectFromBytes],
  );

  // Automatically load ?scene=<url> (or ?project=<url>) when opening a TerraView share link
  const initialSceneUrlHandledRef = useRef(false);
  useEffect(() => {
    if (initialSceneUrlHandledRef.current) return;
    initialSceneUrlHandledRef.current = true;
    const params = new URLSearchParams(window.location.search);
    const sceneParam = params.get('scene') ?? params.get('project');
    if (sceneParam && sceneParam.trim()) {
      loadRemoteSceneFromUrl(sceneParam.trim());
    }
  }, [loadRemoteSceneFromUrl]);

  const rawSourceBytes = useMemo(() => {
    let total = 0;
    for (const m of modelLayers) total += m.stats.fileSizeBytes;
    for (const img of imageryLayers) total += img.fileSizeBytes;
    for (const k of kmlLayers) total += k.fileSizeBytes;
    return total;
  }, [modelLayers, imageryLayers, kmlLayers]);

  const handleOpenProjectClick = useCallback(async () => {
    if (window.desktopAPI?.isElectron) {
      const paths = await window.desktopAPI.openFilesDialog();
      if (paths.length === 0) return;
      const projPath = paths.find((p) => isProjectFileName(p)) ?? paths[0];
      try {
        const data = await window.desktopAPI.readFile(projPath);
        if (isProjectFileName(data.name)) {
          await loadProjectFromBytes(data.name, new Uint8Array(data.bytes));
        } else {
          showToast('error', 'Please select a .tvw project file.');
        }
      } catch (err) {
        showToast('error', err instanceof Error ? err.message : 'Unable to read project file.');
      }
      return;
    }
    projectFileInputRef.current?.click();
  }, [loadProjectFromBytes, showToast]);

  const handleProjectFileInputChange = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    const buf = await file.arrayBuffer();
    await loadProjectFromBytes(file.name, new Uint8Array(buf));
  };

  const handleNewProject = useCallback(() => {
    if (videoExportProgress?.active) return;
    for (const obj of modelObjectsRef.current.values()) {
      applyImageryDrapeToDem(obj, null);
      disposeObject3D(obj);
    }
    modelObjectsRef.current.clear();
    modelSourcesRef.current.clear();
    for (const imgAsset of imageryAssetsRef.current.values()) {
      imgAsset.texture.dispose();
    }
    imageryAssetsRef.current.clear();
    imagerySourcesRef.current.clear();

    setProjectName('Untitled Project');
    setWorldOrigin({ lat: 0, lon: 0, alt: 0 });
    setActiveCrs({ kind: 'wgs84' });
    setVerticalExaggeration(1.0);
    setShowGrid(true);
    setAutoOrbit(false);
    setModelLayers([]);
    setImageryLayers([]);
    setKmlLayers([]);
    setGeometryFeatures([]);
    setDraftGeometryVertices([]);
    setGeometryDrawTool('none');
    setHighlightedGeometryId(null);
    setFocusGeometryId(null);
    setProfileDrawMode(false);
    setProfilePointMode(false);
    setProfileData(null);
    setProfileVertexCount(0);
    setProfileAnnotations([]);
    setProfileTitle('3D Elevation Profile');
    setHighlightedProfilePointId(null);
    setFocusProfilePointId(null);
    setCameraKeyframes([]);
    setIsPreviewPlaying(false);
    setPreviewTimeSec(0);
    setMeasureMode(false);
    viewportRef.current?.clearMeasurement();
    viewportRef.current?.clearProfile();
    showToast('info', 'Started a new empty project.');
  }, [videoExportProgress?.active, showToast]);

  // Process imported binary buffers (from web file picker, drag-and-drop, or Electron native dialog)
  const importFileEntries = useCallback(
    async (
      files: { name: string; bytes: Uint8Array }[],
      options?: { targetDemId?: string | null },
    ) => {
      if (files.length === 0) return;

      // If a .tvw project file is dropped or selected, load the full project
      const projectEntry = files.find((f) => isProjectFileName(f.name));
      if (projectEntry) {
        await loadProjectFromBytes(projectEntry.name, projectEntry.bytes);
        return;
      }

      setIsLoadingFiles(true);

      const targetDemId = options?.targetDemId ?? null;
      const hasExistingLayers = modelLayers.length > 0 || kmlLayers.length > 0;
      let currentOrigin: GeoPoint | null = hasExistingLayers ? worldOrigin : null;

      const addedModels: ModelLayerMeta[] = [];
      const addedImagery: ParsedImageryAsset[] = [];
      const addedKmls: KmlLayerMeta[] = [];
      const errors: string[] = [];
      const notes: string[] = [];

      // 1. Collect companion world files (.jgw/.jpgw/.tfw/.wld) and projection files (.prj)
      const textDecoder = new TextDecoder('utf-8');
      const worldFilesByStem = new Map<string, { name: string; text: string }>();
      const prjFilesByStem = new Map<string, string>();
      const nonSidecarFiles: { name: string; bytes: Uint8Array }[] = [];

      for (const entry of files) {
        if (isWorldFileName(entry.name)) {
          worldFilesByStem.set(getFileStem(entry.name), {
            name: entry.name,
            text: textDecoder.decode(entry.bytes),
          });
        } else if (isPrjFileName(entry.name)) {
          prjFilesByStem.set(getFileStem(entry.name), textDecoder.decode(entry.bytes));
        } else {
          nonSidecarFiles.push(entry);
        }
      }

      const usedWorldStems = new Set<string>();
      const singleUnmatchedWorld =
        worldFilesByStem.size === 1 ? Array.from(worldFilesByStem.entries())[0] : null;
      const singlePrjText = prjFilesByStem.size === 1 ? Array.from(prjFilesByStem.values())[0] : undefined;

      // 2. Pre-classify .tif/.tiff files (elevation DEM vs RGB orthophoto imagery)
      const tiffKinds = new Map<string, 'dem' | 'rgb'>();
      for (const entry of nonSidecarFiles) {
        const lower = entry.name.toLowerCase();
        if (lower.endsWith('.tif') || lower.endsWith('.tiff')) {
          if (targetDemId) {
            tiffKinds.set(entry.name, 'rgb');
          } else {
            try {
              tiffKinds.set(entry.name, await inspectTiffKind(entry.bytes));
            } catch {
              tiffKinds.set(entry.name, 'dem');
            }
          }
        }
      }

      // Sort: 3D models & DEMs first (so they establish origin & exist for auto-draping), then imagery, then KML
      const sorted = [...nonSidecarFiles].sort((a, b) => {
        const rank = (name: string) => {
          const lower = name.toLowerCase();
          if (
            lower.endsWith('.slpk') ||
            lower.endsWith('.las') ||
            lower.endsWith('.glb') ||
            lower.endsWith('.gltf') ||
            lower.endsWith('.obj')
          ) {
            return 0;
          }
          if (lower.endsWith('.tif') || lower.endsWith('.tiff')) {
            return tiffKinds.get(name) === 'rgb' ? 1 : 0;
          }
          if (isJpgFileName(name)) return 1;
          return 2;
        };
        return rank(a.name) - rank(b.name);
      });

      const imageFileCount = nonSidecarFiles.filter((f) => {
        const lower = f.name.toLowerCase();
        return (
          isJpgFileName(f.name) ||
          ((lower.endsWith('.tif') || lower.endsWith('.tiff')) && tiffKinds.get(f.name) === 'rgb')
        );
      }).length;

      for (const entry of sorted) {
        const lower = entry.name.toLowerCase();
        try {
          if (lower.endsWith('.slpk')) {
            const { result, suggestedOrigin } = await parseSlpkFile(
              entry.name,
              entry.bytes,
              currentOrigin,
            );
            currentOrigin = suggestedOrigin;
            modelObjectsRef.current.set(result.meta.id, result.group);
            modelSourcesRef.current.set(result.meta.id, {
              fileName: entry.name,
              bytes: entry.bytes,
            });
            addedModels.push(result.meta);
          } else if (lower.endsWith('.tif') || lower.endsWith('.tiff')) {
            const kind = tiffKinds.get(entry.name) ?? 'dem';
            if (kind === 'rgb') {
              const stem = getFileStem(entry.name);
              const matchedWorld =
                worldFilesByStem.get(stem) ??
                (imageFileCount === 1 && singleUnmatchedWorld ? singleUnmatchedWorld[1] : undefined);
              if (matchedWorld) usedWorldStems.add(getFileStem(matchedWorld.name));
              const matchedPrj = prjFilesByStem.get(stem) ?? (imageFileCount === 1 ? singlePrjText : undefined);

              const parsedImg = await parseRgbTiffImagery(
                entry.name,
                entry.bytes,
                matchedWorld?.text,
                matchedWorld?.name,
                matchedPrj,
              );
              imageryAssetsRef.current.set(parsedImg.meta.id, parsedImg);
              imagerySourcesRef.current.set(parsedImg.meta.id, {
                fileName: entry.name,
                bytes: entry.bytes,
                worldFileName: matchedWorld?.name,
                worldFileText: matchedWorld?.text,
                prjText: matchedPrj,
              });
              addedImagery.push(parsedImg);
            } else {
              const { result, suggestedOrigin } = await parseDemTiffFile(
                entry.name,
                entry.bytes,
                currentOrigin,
              );
              currentOrigin = suggestedOrigin;
              modelObjectsRef.current.set(result.meta.id, result.group);
              modelSourcesRef.current.set(result.meta.id, {
                fileName: entry.name,
                bytes: entry.bytes,
              });
              addedModels.push(result.meta);
            }
          } else if (isJpgFileName(entry.name)) {
            const stem = getFileStem(entry.name);
            const matchedWorld =
              worldFilesByStem.get(stem) ??
              (imageFileCount === 1 && singleUnmatchedWorld ? singleUnmatchedWorld[1] : undefined);
            if (matchedWorld) usedWorldStems.add(getFileStem(matchedWorld.name));
            const matchedPrj = prjFilesByStem.get(stem) ?? (imageFileCount === 1 ? singlePrjText : undefined);

            const parsedImg = await parseJpgWithWorldFile(
              entry.name,
              entry.bytes,
              matchedWorld?.text,
              matchedWorld?.name,
              matchedPrj,
            );
            imageryAssetsRef.current.set(parsedImg.meta.id, parsedImg);
            imagerySourcesRef.current.set(parsedImg.meta.id, {
              fileName: entry.name,
              bytes: entry.bytes,
              worldFileName: matchedWorld?.name,
              worldFileText: matchedWorld?.text,
              prjText: matchedPrj,
            });
            addedImagery.push(parsedImg);
          } else if (lower.endsWith('.kml') || lower.endsWith('.kmz')) {
            const kmlLayer = await parseKmlOrKmzFile(
              entry.name,
              entry.bytes,
              kmlLayers.length + addedKmls.length,
            );
            if (!currentOrigin) {
              currentOrigin = kmlLayer.center;
            }
            addedKmls.push(kmlLayer);
          } else if (isLasFileName(entry.name)) {
            const stem = getFileStem(entry.name);
            const matchedPrj = prjFilesByStem.get(stem) ?? singlePrjText;
            const { result, suggestedOrigin } = await parseLasPointCloudFile(
              entry.name,
              entry.bytes,
              currentOrigin,
              matchedPrj,
            );
            currentOrigin = suggestedOrigin;
            modelObjectsRef.current.set(result.meta.id, result.group);
            modelSourcesRef.current.set(result.meta.id, {
              fileName: entry.name,
              bytes: entry.bytes,
            });
            addedModels.push(result.meta);
          } else if (
            lower.endsWith('.glb') ||
            lower.endsWith('.gltf') ||
            lower.endsWith('.obj')
          ) {
            const anchor = currentOrigin ?? worldOrigin;
            const parsed = await parseStandard3DModel(entry.name, entry.bytes, anchor);
            modelObjectsRef.current.set(parsed.meta.id, parsed.group);
            modelSourcesRef.current.set(parsed.meta.id, {
              fileName: entry.name,
              bytes: entry.bytes,
            });
            addedModels.push(parsed.meta);
          } else {
            errors.push(
              `${entry.name}: unsupported format (use .tvw, .slpk, .las, .tif, .tiff, .jpg + .jgw, .kml, .kmz, .glb, .gltf, or .obj).`,
            );
          }
        } catch (err) {
          errors.push(
            `${entry.name}: ${err instanceof Error ? err.message : 'Failed to parse file.'}`,
          );
        }
      }

      // 3. Handle any standalone world files (.jgw/.tfw/.wld) dropped after an image was already imported
      const updatedExistingImagery = new Map<string, ImageryTextureMeta>();
      for (const [stem, wf] of worldFilesByStem.entries()) {
        if (usedWorldStems.has(stem)) continue;
        // Find matching existing imagery layer by stem, or sole unreferenced JPG/TIFF
        const existingList = Array.from(imageryAssetsRef.current.values());
        const match =
          existingList.find((a) => getFileStem(a.meta.name) === stem) ??
          (existingList.length === 1 && !existingList[0].meta.hasWorldFile ? existingList[0] : undefined);
        if (match) {
          const upgraded = attachWorldFileToImagery(match, wf.text, wf.name);
          if (upgraded) {
            imageryAssetsRef.current.set(upgraded.meta.id, upgraded);
            const src = imagerySourcesRef.current.get(upgraded.meta.id);
            if (src) {
              imagerySourcesRef.current.set(upgraded.meta.id, {
                ...src,
                worldFileName: wf.name,
                worldFileText: wf.text,
              });
            }
            updatedExistingImagery.set(upgraded.meta.id, upgraded.meta);
            notes.push(`Attached ${wf.name} to "${upgraded.meta.name}"`);
          } else {
            errors.push(`${wf.name}: invalid world file (expected 6 numeric affine lines).`);
          }
        } else {
          errors.push(
            `${wf.name}: import the matching .jpg or .tif image together with this world file.`,
          );
        }
      }

      // 4. Auto-drape newly imported imagery onto target DEM (or matching overlapping / sole DEM),
      //    and re-drape any DEMs whose existing imagery just received a .jgw world file.
      const combinedModels = [...modelLayers, ...addedModels];
      const demModels = combinedModels.filter((m) => m.format === 'tif');
      const demDrapeUpdates = new Map<
        string,
        { drapedTextureId: string; drapedTextureMode: 'georeferenced' | 'stretched' | null }
      >();

      // Re-apply upgraded existing imagery to any DEM currently using it
      if (updatedExistingImagery.size > 0) {
        for (const dem of demModels) {
          if (dem.drapedTextureId && updatedExistingImagery.has(dem.drapedTextureId)) {
            const demObj = modelObjectsRef.current.get(dem.id);
            const asset = imageryAssetsRef.current.get(dem.drapedTextureId);
            if (demObj && asset) {
              const res = applyImageryDrapeToDem(demObj, asset);
              demDrapeUpdates.set(dem.id, {
                drapedTextureId: asset.meta.id,
                drapedTextureMode: res.mode,
              });
            }
          }
        }
      }

      // Drape newly added imagery
      for (const imgAsset of addedImagery) {
        let chosenDem: ModelLayerMeta | undefined;
        if (targetDemId) {
          chosenDem = demModels.find((m) => m.id === targetDemId);
        } else {
          // Prefer a DEM that geographically overlaps this imagery
          chosenDem =
            demModels.find((m) => {
              const obj = modelObjectsRef.current.get(m.id);
              return obj ? doesImageryOverlapDem(obj, imgAsset) : false;
            }) ??
            (demModels.length === 1 ? demModels[0] : undefined);
        }

        if (chosenDem) {
          const demObj = modelObjectsRef.current.get(chosenDem.id);
          if (demObj) {
            const drapeRes = applyImageryDrapeToDem(demObj, imgAsset);
            demDrapeUpdates.set(chosenDem.id, {
              drapedTextureId: imgAsset.meta.id,
              drapedTextureMode: drapeRes.mode,
            });
            notes.push(
              `Draped "${imgAsset.meta.name}" onto DEM "${chosenDem.name}" (${
                drapeRes.mode === 'georeferenced'
                  ? `georeferenced · ${Math.round(drapeRes.coveragePercent)}% cover`
                  : 'fitted to DEM bounds'
              })`,
            );
          }
        } else if (demModels.length === 0) {
          notes.push(
            `Loaded imagery "${imgAsset.meta.name}" — import a DEM (.tif) to drape it onto 3D terrain`,
          );
        } else {
          notes.push(
            `Loaded imagery "${imgAsset.meta.name}" — choose it in any DEM layer's Drape Texture menu`,
          );
        }
      }

      if (currentOrigin) {
        setWorldOrigin(currentOrigin);
      }

      if (addedModels.length > 0 || demDrapeUpdates.size > 0) {
        setModelLayers((prev) =>
          [...prev, ...addedModels].map((m) => {
            const upd = demDrapeUpdates.get(m.id);
            if (!upd) return m;
            return {
              ...m,
              drapedTextureId: upd.drapedTextureId,
              drapedTextureMode: upd.drapedTextureMode,
              stats: { ...m.stats, textured: true },
            };
          }),
        );
      }

      if (addedImagery.length > 0 || updatedExistingImagery.size > 0) {
        setImageryLayers((prev) => [
          ...prev.map((item) => updatedExistingImagery.get(item.id) ?? item),
          ...addedImagery.map((a) => a.meta),
        ]);
      }

      if (addedKmls.length > 0) {
        setKmlLayers((prev) => [...prev, ...addedKmls]);
      }

      // Focus camera on newly imported asset using exact mesh bounding box for 3D models
      if (addedModels.length > 0) {
        const firstModelId = addedModels[0].id;
        window.setTimeout(() => {
          viewportRef.current?.focusModelById(firstModelId);
        }, 90);
      } else if (addedKmls.length > 0) {
        const firstKmlBounds = addedKmls[0].bounds;
        window.setTimeout(() => {
          viewportRef.current?.focusBounds(firstKmlBounds);
        }, 90);
      }

      setIsLoadingFiles(false);

      if (errors.length > 0) {
        showToast('error', errors.join(' '));
      } else if (
        addedModels.length > 0 ||
        addedKmls.length > 0 ||
        addedImagery.length > 0 ||
        notes.length > 0
      ) {
        const summaryParts: string[] = [];
        if (addedModels.length > 0) {
          const m = addedModels[0];
          summaryParts.push(
            `Loaded ${addedModels.length} 3D model${addedModels.length > 1 ? 's' : ''} at ${formatLat(m.origin.lat)}, ${formatLon(m.origin.lon)}`,
          );
        }
        if (notes.length > 0) {
          summaryParts.push(...notes);
        }
        if (addedKmls.length > 0) {
          const totalFeats = addedKmls.reduce((sum, l) => sum + l.features.length, 0);
          summaryParts.push(
            `Overlaid ${totalFeats} elevated KML/KMZ feature${totalFeats === 1 ? '' : 's'}`,
          );
        }
        showToast('info', summaryParts.join(' · '));
        setActiveTab('layers');
        setDockCollapsed(false);
      }
    },
    [kmlLayers.length, loadProjectFromBytes, modelLayers, showToast, worldOrigin],
  );

  // Electron Windows native file launch & double-click association listener
  useEffect(() => {
    const api = window.desktopAPI;
    if (!api) return;

    const loadPaths = async (paths: string[]) => {
      if (paths.length === 0) return;
      const entries: { name: string; bytes: Uint8Array }[] = [];
      for (const p of paths) {
        try {
          const data = await api.readFile(p);
          entries.push({ name: data.name, bytes: new Uint8Array(data.bytes) });
        } catch (err) {
          showToast('error', err instanceof Error ? err.message : 'Unable to read local file.');
        }
      }
      if (entries.length > 0) {
        await importFileEntries(entries);
      }
    };

    api.getLaunchFiles().then(loadPaths).catch(() => {});
    const unsubscribe = api.onOpenFiles((paths) => {
      loadPaths(paths);
    });
    return unsubscribe;
  }, [importFileEntries, showToast]);

  const handleImportClick = useCallback(async () => {
    if (window.desktopAPI?.isElectron) {
      const paths = await window.desktopAPI.openFilesDialog();
      if (paths.length === 0) return;
      const entries: { name: string; bytes: Uint8Array }[] = [];
      for (const p of paths) {
        try {
          const data = await window.desktopAPI.readFile(p);
          entries.push({ name: data.name, bytes: new Uint8Array(data.bytes) });
        } catch (err) {
          showToast('error', err instanceof Error ? err.message : 'Unable to read selected file.');
        }
      }
      if (entries.length > 0) {
        await importFileEntries(entries);
      }
      return;
    }
    fileInputRef.current?.click();
  }, [importFileEntries, showToast]);

  const handleFileInputChange = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = ev.target.files;
    if (!fileList || fileList.length === 0) return;
    const entries: { name: string; bytes: Uint8Array }[] = [];
    for (let i = 0; i < fileList.length; i++) {
      const f = fileList[i];
      const buf = await f.arrayBuffer();
      entries.push({ name: f.name, bytes: new Uint8Array(buf) });
    }
    ev.target.value = '';
    await importFileEntries(entries);
  };

  const handleDrop = async (ev: React.DragEvent<HTMLDivElement>) => {
    ev.preventDefault();
    setIsDraggingFiles(false);
    const fileList = ev.dataTransfer.files;
    if (!fileList || fileList.length === 0) return;
    const entries: { name: string; bytes: Uint8Array }[] = [];
    for (let i = 0; i < fileList.length; i++) {
      const f = fileList[i];
      const buf = await f.arrayBuffer();
      entries.push({ name: f.name, bytes: new Uint8Array(buf) });
    }
    await importFileEntries(entries);
  };

  const handleNavTabClick = (tab: DockTab) => {
    setActiveTab(tab);
    setDockCollapsed(false);
  };

  const handleDrapeImageUploadClick = useCallback(
    async (demId: string) => {
      if (window.desktopAPI?.isElectron) {
        const paths = await window.desktopAPI.openFilesDialog();
        if (paths.length === 0) return;
        const entries: { name: string; bytes: Uint8Array }[] = [];
        for (const p of paths) {
          try {
            const data = await window.desktopAPI.readFile(p);
            entries.push({ name: data.name, bytes: new Uint8Array(data.bytes) });
          } catch (err) {
            showToast('error', err instanceof Error ? err.message : 'Unable to read selected file.');
          }
        }
        if (entries.length > 0) {
          await importFileEntries(entries, { targetDemId: demId });
        }
        return;
      }
      pendingDrapeDemIdRef.current = demId;
      drapeFileInputRef.current?.click();
    },
    [importFileEntries, showToast],
  );

  const handleDrapeFileInputChange = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = ev.target.files;
    const targetDemId = pendingDrapeDemIdRef.current;
    pendingDrapeDemIdRef.current = null;
    if (!fileList || fileList.length === 0) return;
    const entries: { name: string; bytes: Uint8Array }[] = [];
    for (let i = 0; i < fileList.length; i++) {
      const f = fileList[i];
      const buf = await f.arrayBuffer();
      entries.push({ name: f.name, bytes: new Uint8Array(buf) });
    }
    ev.target.value = '';
    await importFileEntries(entries, { targetDemId });
  };

  const handleAssignDemDrapeTexture = useCallback(
    (demId: string, imageryId: string | null) => {
      const demObj = modelObjectsRef.current.get(demId);
      if (!demObj) return;
      const asset = imageryId ? (imageryAssetsRef.current.get(imageryId) ?? null) : null;
      const res = applyImageryDrapeToDem(demObj, asset);

      setModelLayers((prev) =>
        prev.map((m) =>
          m.id === demId
            ? {
                ...m,
                drapedTextureId: asset ? asset.meta.id : null,
                drapedTextureMode: res.mode,
                stats: { ...m.stats, textured: Boolean(asset) },
              }
            : m,
        ),
      );

      if (asset) {
        const demName = modelLayers.find((m) => m.id === demId)?.name ?? 'DEM';
        showToast(
          'info',
          `Draped "${asset.meta.name}" onto "${demName}" (${
            res.mode === 'georeferenced'
              ? `georeferenced · ${Math.round(res.coveragePercent)}% cover`
              : 'fitted to DEM bounds'
          }).`,
        );
      }
    },
    [modelLayers, showToast],
  );

  const handleRemoveImageryLayer = useCallback((imageryId: string) => {
    // Detach from any DEM layers currently using this imagery before disposing GPU texture
    for (const [modelId, obj] of modelObjectsRef.current.entries()) {
      const layer = modelLayers.find((m) => m.id === modelId);
      if (layer?.drapedTextureId === imageryId) {
        applyImageryDrapeToDem(obj, null);
      }
    }
    setModelLayers((prev) =>
      prev.map((m) =>
        m.drapedTextureId === imageryId
          ? {
              ...m,
              drapedTextureId: null,
              drapedTextureMode: null,
              stats: { ...m.stats, textured: false },
            }
          : m,
      ),
    );
    const asset = imageryAssetsRef.current.get(imageryId);
    if (asset) {
      asset.texture.dispose();
      imageryAssetsRef.current.delete(imageryId);
    }
    imagerySourcesRef.current.delete(imageryId);
    setImageryLayers((prev) => prev.filter((img) => img.id !== imageryId));
  }, [modelLayers]);

  const handleUpdateModelLayer = (id: string, patch: Partial<ModelLayerMeta>) => {
    setModelLayers((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  };

  const handleRemoveModelLayer = (id: string) => {
    const obj = modelObjectsRef.current.get(id);
    if (obj) {
      // Detach any shared imagery texture so removing a DEM never disposes the imagery library texture
      applyImageryDrapeToDem(obj, null);
      disposeObject3D(obj);
      modelObjectsRef.current.delete(id);
    }
    modelSourcesRef.current.delete(id);
    setModelLayers((prev) => prev.filter((m) => m.id !== id));
  };

  const handleUpdateKmlLayer = (id: string, patch: Partial<KmlLayerMeta>) => {
    setKmlLayers((prev) => prev.map((k) => (k.id === id ? { ...k, ...patch } : k)));
  };

  const handleRemoveKmlLayer = (id: string) => {
    setKmlLayers((prev) => prev.filter((k) => k.id !== id));
  };

  // Video Keyframe & Export Handlers
  const handleAutoOrbitKeyframes = () => {
    if (videoExportProgress?.active) return;
    const generated = viewportRef.current?.generateOrbitKeyframes() ?? [];
    if (generated.length === 0) return;
    setIsPreviewPlaying(false);
    setPreviewTimeSec(0);
    setCameraPathLoop(true);
    setCameraInterpolation('smooth');
    setShowCameraPath(true);
    const layerOpacities = Object.fromEntries(modelLayers.map((m) => [m.id, m.opacity]));
    const stamped: CameraKeyframe[] = generated.map((g, i) => ({
      ...g,
      id: `kf-orbit-${Date.now()}-${i}`,
      layerOpacities: { ...layerOpacities },
    }));
    setCameraKeyframes(stamped);
    showToast('info', 'Generated a 4-keyframe 360° orbit path around the scene. Click Preview or Export Video.');
  };

  const handleJumpToKeyframe = (kf: CameraKeyframe) => {
    setIsPreviewPlaying(false);
    viewportRef.current?.jumpToKeyframe(kf);
  };

  const handleUpdateKeyframePose = (id: string) => {
    const captured = viewportRef.current?.captureCurrentCamera();
    if (!captured) return;
    const layerOpacities = Object.fromEntries(modelLayers.map((m) => [m.id, m.opacity]));
    setCameraKeyframes((prev) =>
      prev.map((kf) =>
        kf.id === id
          ? {
              ...kf,
              position: captured.position,
              target: captured.target,
              fov: captured.fov,
              layerOpacities,
              thumbnail: captured.thumbnail ?? kf.thumbnail,
            }
          : kf,
      ),
    );
    showToast('info', 'Updated keyframe with current camera view and layer opacities.');
  };

  const handleUpdateKeyframeMeta = (
    id: string,
    patch: Partial<Pick<CameraKeyframe, 'label' | 'durationToNext'>>,
  ) => {
    setCameraKeyframes((prev) => prev.map((kf) => (kf.id === id ? { ...kf, ...patch } : kf)));
  };

  const handleUpdateKeyframeLayerOpacity = (
    keyframeId: string,
    layerId: string,
    opacity: number,
  ) => {
    const clamped = Math.max(0, Math.min(1, opacity));
    const defaults = Object.fromEntries(modelLayers.map((m) => [m.id, m.opacity]));
    const existing = cameraKeyframes.find((kf) => kf.id === keyframeId);
    const previewMap = { ...defaults, ...(existing?.layerOpacities ?? {}), [layerId]: clamped };
    setIsPreviewPlaying(false);
    setCameraKeyframes((prev) =>
      prev.map((kf) =>
        kf.id === keyframeId
          ? {
              ...kf,
              layerOpacities: { ...defaults, ...(kf.layerOpacities ?? {}), [layerId]: clamped },
            }
          : kf,
      ),
    );
    viewportRef.current?.applyLayerOpacities(previewMap);
  };

  const handleMoveKeyframe = (index: number, direction: -1 | 1) => {
    const nextIdx = index + direction;
    setCameraKeyframes((prev) => {
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  };

  const handleRemoveKeyframe = (id: string) => {
    setIsPreviewPlaying(false);
    setCameraKeyframes((prev) => prev.filter((kf) => kf.id !== id));
  };

  const handleClearKeyframes = () => {
    setIsPreviewPlaying(false);
    setPreviewTimeSec(0);
    setCameraKeyframes([]);
  };

  const handleVideoTimingModeChange = (nextMode: VideoTimingMode) => {
    if (nextMode === videoTimingMode) return;
    setIsPreviewPlaying(false);
    if (nextMode === 'manual' && cameraKeyframes.length >= 2) {
      // Bake the current evenly split duration into each keyframe as a seamless starting point
      const segCount = cameraPathLoop ? cameraKeyframes.length : cameraKeyframes.length - 1;
      const splitSec = Math.max(
        0.1,
        Math.round((Math.max(1, overallVideoDuration) / Math.max(1, segCount)) * 100) / 100,
      );
      setCameraKeyframes((prev) => prev.map((kf) => ({ ...kf, durationToNext: splitSec })));
    } else if (nextMode === 'even' && cameraKeyframes.length >= 2) {
      // Seed overall duration from the current manual sum so switching feels smooth
      const manualTotal = getCameraPathDuration(cameraKeyframes, cameraPathLoop);
      if (manualTotal >= 1) {
        setOverallVideoDuration(Math.round(manualTotal * 10) / 10);
      }
    }
    setVideoTimingMode(nextMode);
  };

  const handleScrubPreviewTime = (timeSec: number) => {
    setIsPreviewPlaying(false);
    setPreviewTimeSec(timeSec);
    viewportRef.current?.applyCameraPathTime(
      effectiveKeyframes,
      timeSec,
      cameraInterpolation,
      cameraPathLoop,
    );
  };

  const handleStartVideoExport = async () => {
    if (effectiveKeyframes.length < 2 || !viewportRef.current) return;
    setIsPreviewPlaying(false);
    const controller = new AbortController();
    exportAbortRef.current = controller;

    const dims =
      videoResolution === '1080p'
        ? { width: 1920, height: 1080 }
        : videoResolution === '720p'
          ? { width: 1280, height: 720 }
          : { width: 0, height: 0 };

    try {
      const result = await viewportRef.current.exportKeyframedVideo(
        effectiveKeyframes,
        {
          width: dims.width,
          height: dims.height,
          fps: videoFps,
          interpolation: cameraInterpolation,
          loop: cameraPathLoop,
          hidePathPreview: true,
        },
        (progress) => setVideoExportProgress(progress),
        controller.signal,
      );

      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
      const filename = `TerraView_Flythrough_${stamp}.${result.extension}`;
      const url = URL.createObjectURL(result.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);

      showToast(
        'info',
        `Exported ${filename} (${(result.blob.size / (1024 * 1024)).toFixed(1)} MB).`,
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        showToast('info', 'Video export cancelled.');
      } else {
        showToast('error', err instanceof Error ? err.message : 'Video export failed.');
      }
    } finally {
      exportAbortRef.current = null;
      setVideoExportProgress(null);
    }
  };

  const handleCancelVideoExport = () => {
    exportAbortRef.current?.abort();
  };

  // 3D Geometry Drawing & Management Handlers
  const handleSelectGeometryTool = useCallback((tool: GeometryDrawTool) => {
    setGeometryDrawTool((prev) => {
      const next = prev === tool ? 'none' : tool;
      if (next !== 'none') {
        setMeasureMode(false);
        setProfileDrawMode(false);
        setProfilePointMode(false);
      }
      return next;
    });
    setDraftGeometryVertices([]);
  }, []);

  const handleFinishGeometryDraft = useCallback(() => {
    if (
      (geometryDrawTool !== 'line' || draftGeometryVertices.length < 2) &&
      (geometryDrawTool !== 'polygon' || draftGeometryVertices.length < 3)
    ) {
      return;
    }
    const kind = geometryDrawTool;
    const verts = draftGeometryVertices;
    const id = `geom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setGeometryFeatures((prev) => {
      const countOfKind = prev.filter((f) => f.kind === kind).length + 1;
      const labelPrefix = kind === 'polygon' ? 'Polygon' : 'Line';
      const feat: SceneGeometryFeature = {
        id,
        kind,
        name: `${labelPrefix} ${countOfKind}`,
        color: pickDefaultGeometryColor(kind, countOfKind - 1),
        visible: true,
        vertices: verts,
        measurements: computeGeometryMeasurements(kind, verts),
      };
      return [...prev, feat];
    });
    setDraftGeometryVertices([]);
    setGeometryDrawTool('none');
    setHighlightedGeometryId(id);
    setFocusGeometryId(id);
    setActiveTab('geometry');
    setDockCollapsed(false);
  }, [geometryDrawTool, draftGeometryVertices]);

  const handleGeometryCanvasClick = useCallback(
    (vertex: GeometryVertex) => {
      if (geometryDrawTool === 'point') {
        const id = `geom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        setGeometryFeatures((prev) => {
          const count = prev.filter((f) => f.kind === 'point').length + 1;
          const feat: SceneGeometryFeature = {
            id,
            kind: 'point',
            name: `Point ${count}`,
            color: pickDefaultGeometryColor('point', count - 1),
            visible: true,
            vertices: [vertex],
            measurements: computeGeometryMeasurements('point', [vertex]),
          };
          return [...prev, feat];
        });
        setHighlightedGeometryId(id);
        setFocusGeometryId(id);
        setActiveTab('geometry');
        setDockCollapsed(false);
        return;
      }

      if (geometryDrawTool === 'line' || geometryDrawTool === 'polygon') {
        setDraftGeometryVertices((prev) => {
          // Deduplicate double-click tail vertex if clicked within 5cm of previous point
          if (prev.length > 0) {
            const last = prev[prev.length - 1].local;
            const d = Math.hypot(
              vertex.local[0] - last[0],
              vertex.local[1] - last[1],
              vertex.local[2] - last[2],
            );
            if (d < 0.05) return prev;
          }
          return [...prev, vertex];
        });
      }
    },
    [geometryDrawTool],
  );

  const handleUndoGeometryVertex = useCallback(() => {
    setDraftGeometryVertices((prev) => prev.slice(0, -1));
  }, []);

  const handleCancelGeometryDraft = useCallback(() => {
    setDraftGeometryVertices([]);
    setGeometryDrawTool('none');
  }, []);

  const handleRenameGeometry = useCallback((id: string, name: string) => {
    setGeometryFeatures((prev) => prev.map((f) => (f.id === id ? { ...f, name } : f)));
  }, []);

  const handleToggleGeometryVisibility = useCallback((id: string) => {
    setGeometryFeatures((prev) =>
      prev.map((f) => (f.id === id ? { ...f, visible: !f.visible } : f)),
    );
  }, []);

  const handleCycleGeometryColor = useCallback((id: string) => {
    setGeometryFeatures((prev) =>
      prev.map((f) =>
        f.id === id ? { ...f, color: cycleGeometryColor(f.kind, f.color) } : f,
      ),
    );
  }, []);

  const handleRemoveGeometry = useCallback((id: string) => {
    setGeometryFeatures((prev) => prev.filter((f) => f.id !== id));
    setHighlightedGeometryId((cur) => (cur === id ? null : cur));
  }, []);

  const handleClearAllGeometry = useCallback(() => {
    setGeometryFeatures([]);
    setDraftGeometryVertices([]);
    setGeometryDrawTool('none');
    setHighlightedGeometryId(null);
  }, []);

  // 3D Elevation Profile Handlers
  const primaryCrsName =
    activeCrs.kind === 'stateplane'
      ? formatActiveCrsLabel(activeCrs)
      : modelLayers.find((m) => m.visible)?.spatialReference.name ||
        modelLayers[0]?.spatialReference.name ||
        'WGS84 (EPSG:4326)';

  const handleToggleProfileDrawMode = () => {
    setProfileDrawMode((prev) => {
      if (!prev) {
        setMeasureMode(false);
        setProfilePointMode(false);
        setGeometryDrawTool('none');
        setDraftGeometryVertices([]);
      }
      return !prev;
    });
  };

  const handleToggleProfilePointMode = () => {
    setProfilePointMode((prev) => {
      if (!prev) {
        setMeasureMode(false);
        setProfileDrawMode(false);
        setGeometryDrawTool('none');
        setDraftGeometryVertices([]);
      }
      return !prev;
    });
  };

  const handlePlaceProfilePoint = useCallback((sample: ProfileSamplePoint) => {
    const id = `pt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setProfileAnnotations((prev) => {
      const nextNum = prev.length + 1;
      const next: ProfilePointAnnotation = {
        id,
        name: `Point ${nextNum}`,
        distance: sample.distance,
        elevation: sample.elevation,
        localX: sample.localX,
        localY: sample.localY,
        localZ: sample.localZ,
        geo: sample.geo,
      };
      return [...prev, next].sort((a, b) => a.distance - b.distance);
    });
    setHighlightedProfilePointId(id);
    setFocusProfilePointId(id);
    setActiveTab('profile');
    setDockCollapsed(false);
  }, []);

  const handleRenameProfilePoint = useCallback((id: string, name: string) => {
    setProfileAnnotations((prev) => prev.map((pt) => (pt.id === id ? { ...pt, name } : pt)));
  }, []);

  const handleRemoveProfilePoint = useCallback((id: string) => {
    setProfileAnnotations((prev) => prev.filter((pt) => pt.id !== id));
    setHighlightedProfilePointId((cur) => (cur === id ? null : cur));
  }, []);

  const handleClearProfilePoints = useCallback(() => {
    setProfileAnnotations([]);
    setHighlightedProfilePointId(null);
  }, []);

  const handleProfileChange = useCallback(
    (prof: ElevationProfileData | null, vCount: number) => {
      setProfileData(prof);
      setProfileVertexCount(vCount);
      if (!prof) {
        setProfileAnnotations([]);
        setProfilePointMode(false);
        setHighlightedProfilePointId(null);
        return;
      }
      // Keep any existing named points snapped smoothly to the updated profile curve
      setProfileAnnotations((prev) => {
        if (prev.length === 0) return prev;
        return prev
          .filter((pt) => pt.distance <= prof.horizontalLength + 0.01)
          .map((pt) => {
            const snapped = sampleProfileAtDistance(prof.samples, pt.distance);
            if (!snapped) return pt;
            return {
              ...pt,
              distance: snapped.distance,
              elevation: snapped.elevation,
              localX: snapped.localX,
              localY: snapped.localY,
              localZ: snapped.localZ,
              geo: snapped.geo,
            };
          });
      });
    },
    [],
  );

  const handleProfileTitleChange = (title: string) => {
    setProfileTitle(title);
    setProfileData((prev) => (prev ? { ...prev, title } : prev));
  };

  const handleExportProfile = async (format: 'pdf' | 'png' | 'jpg') => {
    if (!profileData) return;
    const sortedAnnotations = [...profileAnnotations].sort((a, b) => a.distance - b.distance);
    const reportData: ElevationProfileData = {
      ...profileData,
      title: profileTitle.trim() || '3D Elevation Profile',
      crsName: primaryCrsName,
      annotations: sortedAnnotations,
    };
    try {
      const filename =
        format === 'pdf'
          ? exportProfileToPdf(reportData, elevationUnit, profileExportTheme, activeCrs)
          : await exportProfileToImage(
              reportData,
              elevationUnit,
              format,
              profileExportTheme,
              activeCrs,
            );
      showToast('info', `Exported ${filename}.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : `Failed to export ${format.toUpperCase()}.`);
    }
  };

  return (
    <div
      className="relative w-screen h-screen overflow-hidden bg-[#0e141d] text-slate-100 flex flex-col"
      onDragOver={(ev) => {
        ev.preventDefault();
        if (!isDraggingFiles) setIsDraggingFiles(true);
      }}
      onDragLeave={(ev) => {
        if (ev.currentTarget === ev.target) setIsDraggingFiles(false);
      }}
      onDrop={handleDrop}
    >
      {/* Hidden multi-format file picker */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".tvw,.terraslpk,.slpk,.las,.tif,.tiff,.jpg,.jpeg,.jgw,.jpgw,.jpegw,.tfw,.tifw,.tiffw,.wld,.prj,.kml,.kmz,.glb,.gltf,.obj"
        onChange={handleFileInputChange}
        className="hidden"
      />
      {/* Hidden DEM drape imagery picker (RGB GeoTIFF or JPG + JGW world file) */}
      <input
        ref={drapeFileInputRef}
        type="file"
        multiple
        accept=".tif,.tiff,.jpg,.jpeg,.jgw,.jpgw,.jpegw,.tfw,.tifw,.tiffw,.wld,.prj"
        onChange={handleDrapeFileInputChange}
        className="hidden"
      />
      {/* Hidden dedicated .tvw project picker */}
      <input
        ref={projectFileInputRef}
        type="file"
        accept=".tvw,.terraslpk"
        onChange={handleProjectFileInputChange}
        className="hidden"
      />

      {/* Top Bar Contract: Single Row, 3 Zones separated by gap-8 */}
      <header className="relative z-30 h-13 shrink-0 px-6 bg-[#0d1118]/95 border-b border-slate-800/90 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <span
          className="text-lg font-semibold tracking-tight text-slate-50 whitespace-nowrap shrink-0"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          TerraView
        </span>

        {/* Zone 2: Single-line Navigation Links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
          {(
            [
              { id: 'layers', label: 'Layers' },
              { id: 'camera', label: 'Navigation' },
              { id: 'geometry', label: 'Geometry' },
              { id: 'profile', label: 'Profile' },
              { id: 'video', label: 'Video' },
              { id: 'geolocation', label: 'Geolocation' },
            ] as { id: DockTab; label: string }[]
          ).map((item) => {
            const isActive = !dockCollapsed && activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavTabClick(item.id)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                  isActive
                    ? 'text-white border-sky-400'
                    : 'text-slate-400 border-transparent hover:text-slate-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={handleImportClick}
            disabled={isLoadingFiles}
            className="flex items-center gap-2 px-4 py-1.5 rounded-lg text-xs font-semibold bg-sky-500 text-slate-950 hover:bg-sky-400 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{isLoadingFiles ? 'Importing...' : 'Import Files'}</span>
          </button>
        </div>
      </header>

      {/* Main Unobstructed 3D Geospatial Viewport */}
      <main className="relative flex-1 w-full min-h-0">
        <GeospatialViewport
          ref={viewportRef}
          worldOrigin={worldOrigin}
          modelLayers={modelLayers}
          modelObjectsRef={modelObjectsRef}
          kmlLayers={kmlLayers}
          showGrid={showGrid}
          verticalExaggeration={verticalExaggeration}
          autoOrbit={autoOrbit && !isPreviewPlaying && !videoExportProgress?.active}
          autoOrbitSpeed={autoOrbitReverse ? -autoOrbitSpeed : autoOrbitSpeed}
          measureMode={measureMode}
          geometryDrawTool={geometryDrawTool}
          geometryFeatures={geometryFeatures}
          draftGeometryVertices={draftGeometryVertices}
          highlightedGeometryId={highlightedGeometryId}
          profileDrawMode={profileDrawMode}
          profilePointMode={profilePointMode}
          profileSampleCount={profileSampleCount}
          profileTitle={profileTitle}
          primaryCrsName={primaryCrsName}
          profileAnnotations={profileAnnotations}
          profileHorizontalLength={profileData?.horizontalLength ?? 0}
          highlightedProfilePointId={highlightedProfilePointId}
          cameraKeyframes={effectiveKeyframes}
          showCameraPath={showCameraPath}
          cameraInterpolation={cameraInterpolation}
          cameraPathLoop={cameraPathLoop}
          onCursorGeoChange={setCursorGeo}
          onCameraAzimuthChange={setAzimuthDeg}
          onMeasurementChange={(res, pending) => {
            setMeasurement(res);
            setPendingMeasurePoint(pending);
          }}
          onProfileChange={handleProfileChange}
          onPlaceProfilePoint={handlePlaceProfilePoint}
          onGeometryCanvasClick={handleGeometryCanvasClick}
          onGeometryDoubleClick={handleFinishGeometryDraft}
        />

        {/* Inline Toast Banner */}
        {toast && (
          <div
            role="status"
            className={`fixed top-16 left-1/2 -translate-x-1/2 z-30 max-w-xl px-4 py-2.5 rounded-lg border text-xs flex items-center gap-3 shadow-xl ${
              toast.kind === 'error'
                ? 'bg-[#251318]/96 border-rose-500/50 text-rose-200'
                : 'bg-[#111722]/96 border-sky-500/40 text-slate-100'
            }`}
          >
            <span className="leading-snug">{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss message"
              className="text-slate-400 hover:text-white shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Collapsible Bottom Control Dock */}
        <BottomControlDock
          projectName={projectName}
          onProjectNameChange={setProjectName}
          isSavingProject={isSavingProject}
          isLoadingFiles={isLoadingFiles}
          onSaveProject={handleSaveProject}
          onOpenProject={handleOpenProjectClick}
          onNewProject={handleNewProject}
          onOpenShareModal={() => {
            setLastWebShareSummary(null);
            setShareModalOpen(true);
          }}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          collapsed={dockCollapsed}
          onToggleCollapse={() => setDockCollapsed((prev) => !prev)}
          cursorGeo={cursorGeo}
          worldOrigin={worldOrigin}
          onUpdateWorldOrigin={setWorldOrigin}
          activeCrs={activeCrs}
          onActiveCrsChange={setActiveCrs}
          azimuthDeg={azimuthDeg}
          onResetNorth={() => viewportRef.current?.resetNorth()}
          elevationUnit={elevationUnit}
          onElevationUnitChange={setElevationUnit}
          verticalExaggeration={verticalExaggeration}
          onVerticalExaggerationChange={setVerticalExaggeration}
          showGrid={showGrid}
          onToggleGrid={() => setShowGrid((prev) => !prev)}
          autoOrbit={autoOrbit}
          onToggleAutoOrbit={() => setAutoOrbit((prev) => !prev)}
          autoOrbitSpeed={autoOrbitSpeed}
          onAutoOrbitSpeedChange={setAutoOrbitSpeed}
          autoOrbitReverse={autoOrbitReverse}
          onToggleAutoOrbitReverse={() => setAutoOrbitReverse((prev) => !prev)}
          measureMode={measureMode}
          onToggleMeasureMode={() => {
            setMeasureMode((prev) => {
              if (prev) {
                viewportRef.current?.clearMeasurement();
              } else {
                setProfileDrawMode(false);
                setProfilePointMode(false);
                setGeometryDrawTool('none');
                setDraftGeometryVertices([]);
              }
              return !prev;
            });
          }}
          measurement={measurement}
          pendingMeasurePoint={pendingMeasurePoint}
          onClearMeasurement={() => viewportRef.current?.clearMeasurement()}
          geometryDrawTool={geometryDrawTool}
          onSelectGeometryTool={handleSelectGeometryTool}
          geometryFeatures={geometryFeatures}
          draftGeometryVertices={draftGeometryVertices}
          highlightedGeometryId={highlightedGeometryId}
          focusGeometryId={focusGeometryId}
          onFinishGeometryDraft={handleFinishGeometryDraft}
          onUndoGeometryVertex={handleUndoGeometryVertex}
          onCancelGeometryDraft={handleCancelGeometryDraft}
          onRenameGeometry={handleRenameGeometry}
          onToggleGeometryVisibility={handleToggleGeometryVisibility}
          onCycleGeometryColor={handleCycleGeometryColor}
          onRemoveGeometry={handleRemoveGeometry}
          onClearAllGeometry={handleClearAllGeometry}
          onHighlightGeometry={setHighlightedGeometryId}
          onFocusGeometry={(feat) => viewportRef.current?.focusGeometryFeature(feat)}
          modelLayers={modelLayers}
          imageryLayers={imageryLayers}
          kmlLayers={kmlLayers}
          onUpdateModelLayer={handleUpdateModelLayer}
          onRemoveModelLayer={handleRemoveModelLayer}
          onFocusModelLayer={(layer) => viewportRef.current?.focusModelById(layer.id)}
          onAssignDemDrapeTexture={handleAssignDemDrapeTexture}
          onUploadDemDrapeImage={handleDrapeImageUploadClick}
          onRemoveImageryLayer={handleRemoveImageryLayer}
          onUpdateKmlLayer={handleUpdateKmlLayer}
          onRemoveKmlLayer={handleRemoveKmlLayer}
          onFocusKmlLayer={(layer) =>
            viewportRef.current?.focusBounds(layer.bounds, layer.verticalOffset)
          }
          onCameraPreset={(preset: CameraPreset) => viewportRef.current?.setCameraPreset(preset)}
          onZoomIn={() => viewportRef.current?.zoomBy(0.75)}
          onZoomOut={() => viewportRef.current?.zoomBy(1.32)}
          onImportClick={handleImportClick}
          cameraKeyframes={effectiveKeyframes}
          showCameraPath={showCameraPath}
          onToggleCameraPath={() => setShowCameraPath((prev) => !prev)}
          cameraInterpolation={cameraInterpolation}
          onCameraInterpolationChange={setCameraInterpolation}
          cameraPathLoop={cameraPathLoop}
          onToggleCameraPathLoop={() => setCameraPathLoop((prev) => !prev)}
          videoTimingMode={videoTimingMode}
          onVideoTimingModeChange={handleVideoTimingModeChange}
          overallVideoDuration={overallVideoDuration}
          onOverallVideoDurationChange={(sec) =>
            setOverallVideoDuration(Math.max(1, Math.min(600, sec)))
          }
          isPreviewPlaying={isPreviewPlaying}
          previewTimeSec={previewTimeSec}
          onTogglePreviewPlay={() => {
            setIsPreviewPlaying((prev) => {
              if (!prev) {
                const total = getCameraPathDuration(effectiveKeyframes, cameraPathLoop);
                if (previewTimeRef.current >= total) {
                  setPreviewTimeSec(0);
                }
              }
              return !prev;
            });
          }}
          onScrubPreviewTime={handleScrubPreviewTime}
          onAddKeyframe={handleAddKeyframe}
          onAutoOrbitKeyframes={handleAutoOrbitKeyframes}
          onJumpToKeyframe={handleJumpToKeyframe}
          onUpdateKeyframePose={handleUpdateKeyframePose}
          onUpdateKeyframeMeta={handleUpdateKeyframeMeta}
          onUpdateKeyframeLayerOpacity={handleUpdateKeyframeLayerOpacity}
          onMoveKeyframe={handleMoveKeyframe}
          onRemoveKeyframe={handleRemoveKeyframe}
          onClearKeyframes={handleClearKeyframes}
          videoResolution={videoResolution}
          onVideoResolutionChange={setVideoResolution}
          videoFps={videoFps}
          onVideoFpsChange={setVideoFps}
          videoExportProgress={videoExportProgress}
          onStartVideoExport={handleStartVideoExport}
          onCancelVideoExport={handleCancelVideoExport}
          profileDrawMode={profileDrawMode}
          onToggleProfileDrawMode={handleToggleProfileDrawMode}
          profilePointMode={profilePointMode}
          onToggleProfilePointMode={handleToggleProfilePointMode}
          profileVertexCount={profileVertexCount}
          profileData={profileData}
          profileAnnotations={profileAnnotations}
          highlightedProfilePointId={highlightedProfilePointId}
          focusProfilePointId={focusProfilePointId}
          onPlaceProfilePoint={handlePlaceProfilePoint}
          onRenameProfilePoint={handleRenameProfilePoint}
          onRemoveProfilePoint={handleRemoveProfilePoint}
          onClearProfilePoints={handleClearProfilePoints}
          onHighlightProfilePoint={setHighlightedProfilePointId}
          onSelectProfilePoint={(id) => {
            setHighlightedProfilePointId(id);
            setFocusProfilePointId(id);
          }}
          profileTitle={profileTitle}
          onProfileTitleChange={handleProfileTitleChange}
          profileSampleCount={profileSampleCount}
          onProfileSampleCountChange={setProfileSampleCount}
          profileExportTheme={profileExportTheme}
          onProfileExportThemeChange={setProfileExportTheme}
          onGenerateCenterProfile={() => {
            setProfileDrawMode(false);
            setProfilePointMode(false);
            setProfileAnnotations([]);
            viewportRef.current?.generateCenterProfile();
          }}
          onUndoProfilePoint={() => viewportRef.current?.undoProfilePoint()}
          onClearProfile={() => {
            setProfileDrawMode(false);
            setProfilePointMode(false);
            setProfileAnnotations([]);
            viewportRef.current?.clearProfile();
          }}
          onProfileHoverSample={(sample: ProfileSamplePoint | null) =>
            viewportRef.current?.setProfileHoverSample(sample)
          }
          onExportProfile={handleExportProfile}
        />

        {/* Drag-and-Drop Overlay */}
        {isDraggingFiles && (
          <div className="pointer-events-none absolute inset-4 z-40 rounded-2xl border-2 border-dashed border-sky-400 bg-[#0d1118]/85 flex flex-col items-center justify-center gap-2 text-center">
            <Upload className="w-8 h-8 text-sky-400" />
            <div className="text-base font-semibold text-white">
              Drop Project Files, 3D Models, or KML/KMZ Overlays
            </div>
            <p className="text-xs text-slate-300">
              Supports .tvw projects, .slpk scene packages, .las point clouds, .tif / .tiff DEMs &amp; RGB orthophotos, .jpg + .jgw world files, .kml / .kmz linework, .glb, .gltf, and .obj
            </p>
          </div>
        )}

        {/* Remote ?scene= Link Download Progress & Graceful CORS Fallback Overlay */}
        {remoteSceneLoad && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
            <div className="w-full max-w-md rounded-xl border border-slate-700/80 bg-[#101620] p-5 text-slate-100 shadow-2xl flex flex-col gap-3">
              {remoteSceneLoad.active ? (
                <>
                  <div className="text-sm font-semibold text-white">Loading Shared 3D Scene...</div>
                  <div className="text-xs font-mono text-slate-400 truncate">
                    {remoteSceneLoad.url}
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-sky-400 transition-all duration-150"
                      style={{
                        width: remoteSceneLoad.totalBytes
                          ? `${Math.min(100, Math.round((remoteSceneLoad.loadedBytes / remoteSceneLoad.totalBytes) * 100))}%`
                          : '45%',
                      }}
                    />
                  </div>
                  <div className="text-xs font-mono tabular-nums text-slate-300">
                    {formatFileSize(remoteSceneLoad.loadedBytes)}
                    {remoteSceneLoad.totalBytes
                      ? ` / ${formatFileSize(remoteSceneLoad.totalBytes)} (${Math.min(100, Math.round((remoteSceneLoad.loadedBytes / remoteSceneLoad.totalBytes) * 100))}%)`
                      : ' downloaded...'}
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-rose-200">
                      Could Not Stream Shared Scene Directly
                    </span>
                    <button
                      type="button"
                      onClick={() => setRemoteSceneLoad(null)}
                      aria-label="Close notice"
                      className="p-1 rounded text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    The file host blocked direct browser loading (CORS) or the link could not be reached.
                    Download the <span className="font-mono text-slate-100">.tvw</span> file below and
                    open or drop it directly into TerraView.
                  </p>
                  <div className="text-[11px] font-mono text-rose-300/90 break-all">
                    {remoteSceneLoad.error}
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-1">
                    <a
                      href={remoteSceneLoad.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-500 text-slate-950 hover:bg-sky-400 transition-colors"
                    >
                      Download .tvw File
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        setRemoteSceneLoad(null);
                        handleOpenProjectClick();
                      }}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 border border-slate-700 text-slate-200 hover:text-white cursor-pointer"
                    >
                      Open Downloaded File
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* Package & Share Scene Modal */}
        <ShareSceneModal
          open={shareModalOpen}
          onClose={() => setShareModalOpen(false)}
          projectName={projectName}
          rawSourceBytes={rawSourceBytes}
          visibleLayerCount={
            modelLayers.filter((m) => m.visible).length +
            kmlLayers.filter((k) => k.visible).length
          }
          totalLayerCount={modelLayers.length + kmlLayers.length}
          isExporting={isExportingWebShare}
          exportStatus={webShareStatus}
          lastExportSummary={lastWebShareSummary}
          onExportWebShare={handleExportWebShare}
          onTestLoadSceneUrl={loadRemoteSceneFromUrl}
        />
      </main>
    </div>
  );
}
