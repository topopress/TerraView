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
import {
  DEMO_WORLD_ORIGIN,
  buildDemoGeospatialScene,
  generateSampleKmzBytes,
  generateSampleSlpkBytes,
} from './geospatial/sampleDataset';
import { parseSlpkFile } from './parsers/slpkParser';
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
import { formatActiveCrsLabel, formatLat, formatLon } from './geospatial/geoMath';

interface ToastMessage {
  kind: 'info' | 'error';
  text: string;
}

export default function App() {
  const viewportRef = useRef<GeospatialViewportHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const modelObjectsRef = useRef<Map<string, THREE.Group>>(new Map());

  const [worldOrigin, setWorldOrigin] = useState<GeoPoint>(DEMO_WORLD_ORIGIN);
  const [modelLayers, setModelLayers] = useState<ModelLayerMeta[]>([]);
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

  // Load realistic georeferenced demo site on initial mount
  const loadDemoScene = useCallback(() => {
    // Clean up existing model objects
    for (const obj of modelObjectsRef.current.values()) {
      disposeObject3D(obj);
    }
    modelObjectsRef.current.clear();

    const bundle = buildDemoGeospatialScene();
    modelObjectsRef.current.set(bundle.modelMeta.id, bundle.modelGroup);
    setWorldOrigin(DEMO_WORLD_ORIGIN);
    setModelLayers([bundle.modelMeta]);
    setKmlLayers(bundle.kmlLayers);
    viewportRef.current?.clearMeasurement();
    setMeasureMode(false);

    window.setTimeout(() => {
      viewportRef.current?.setCameraPreset('perspective');
    }, 60);
  }, []);

  useEffect(() => {
    loadDemoScene();
  }, [loadDemoScene]);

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

  // Keyboard shortcuts: 'H' toggles HUD, 'K' captures keyframe on Video tab, 'Enter' finishes geometry, 'Escape' cancels active tool
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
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

  // Process imported binary buffers (from web file picker, drag-and-drop, or Electron native dialog)
  const importFileEntries = useCallback(
    async (files: { name: string; bytes: Uint8Array }[]) => {
      if (files.length === 0) return;
      setIsLoadingFiles(true);

      let currentOrigin: GeoPoint | null =
        modelLayers.length > 0 && !(modelLayers.length === 1 && modelLayers[0].format === 'demo')
          ? worldOrigin
          : null;

      const addedModels: ModelLayerMeta[] = [];
      const addedKmls: KmlLayerMeta[] = [];
      const errors: string[] = [];

      // Sort so .slpk / 3D models establish geolocation origin before KML/KMZ overlays if replacing demo
      const sorted = [...files].sort((a, b) => {
        const aIsModel = /\.(slpk|glb|gltf|obj)$/i.test(a.name) ? 0 : 1;
        const bIsModel = /\.(slpk|glb|gltf|obj)$/i.test(b.name) ? 0 : 1;
        return aIsModel - bIsModel;
      });

      const isOnlyDemoLoaded =
        modelLayers.length === 1 && modelLayers[0].format === 'demo';

      for (const entry of sorted) {
        const lower = entry.name.toLowerCase();
        try {
          if (lower.endsWith('.slpk')) {
            const { result, suggestedOrigin } = await parseSlpkFile(
              entry.name,
              entry.bytes,
              currentOrigin ?? (isOnlyDemoLoaded ? null : worldOrigin),
            );
            currentOrigin = suggestedOrigin;
            modelObjectsRef.current.set(result.meta.id, result.group);
            addedModels.push(result.meta);
          } else if (lower.endsWith('.kml') || lower.endsWith('.kmz')) {
            const kmlLayer = await parseKmlOrKmzFile(
              entry.name,
              entry.bytes,
              kmlLayers.length + addedKmls.length,
            );
            // If no real model is loaded and KML is far from demo site, re-anchor origin to KML center
            if (!currentOrigin && isOnlyDemoLoaded) {
              const distDeg = Math.hypot(
                kmlLayer.center.lat - DEMO_WORLD_ORIGIN.lat,
                kmlLayer.center.lon - DEMO_WORLD_ORIGIN.lon,
              );
              if (distDeg > 0.05) {
                currentOrigin = kmlLayer.center;
              }
            }
            addedKmls.push(kmlLayer);
          } else if (
            lower.endsWith('.glb') ||
            lower.endsWith('.gltf') ||
            lower.endsWith('.obj')
          ) {
            const anchor = currentOrigin ?? worldOrigin;
            const parsed = await parseStandard3DModel(entry.name, entry.bytes, anchor);
            modelObjectsRef.current.set(parsed.meta.id, parsed.group);
            addedModels.push(parsed.meta);
          } else {
            errors.push(`${entry.name}: unsupported format (use .slpk, .kml, .kmz, .glb, .gltf, or .obj).`);
          }
        } catch (err) {
          errors.push(
            `${entry.name}: ${err instanceof Error ? err.message : 'Failed to parse file.'}`,
          );
        }
      }

      if (currentOrigin) {
        // Check if origin shifted far away from the demo site (> 5km); if so, hide demo so real data is unobstructed
        const shiftedFar =
          Math.hypot(
            currentOrigin.lat - DEMO_WORLD_ORIGIN.lat,
            currentOrigin.lon - DEMO_WORLD_ORIGIN.lon,
          ) > 0.05;

        setWorldOrigin(currentOrigin);

        if (addedModels.length > 0) {
          setModelLayers((prev) => [
            ...prev.map((m) => (m.format === 'demo' && shiftedFar ? { ...m, visible: false } : m)),
            ...addedModels,
          ]);
        }
        if (addedKmls.length > 0) {
          setKmlLayers((prev) => [
            ...prev.map((k) => (shiftedFar && k.name.includes('115kV') ? { ...k, visible: false } : k)),
            ...addedKmls,
          ]);
        }
      } else {
        if (addedModels.length > 0) {
          setModelLayers((prev) => [...prev, ...addedModels]);
        }
        if (addedKmls.length > 0) {
          setKmlLayers((prev) => [...prev, ...addedKmls]);
        }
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
      } else if (addedModels.length > 0 || addedKmls.length > 0) {
        const summaryParts: string[] = [];
        if (addedModels.length > 0) {
          const m = addedModels[0];
          summaryParts.push(
            `Loaded ${addedModels.length} 3D model${addedModels.length > 1 ? 's' : ''} at ${formatLat(m.origin.lat)}, ${formatLon(m.origin.lon)}`,
          );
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
    [kmlLayers.length, modelLayers, showToast, worldOrigin],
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

  const triggerBinaryDownload = (filename: string, bytes: Uint8Array) => {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadSampleSlpk = () => {
    const bytes = generateSampleSlpkBytes(worldOrigin);
    triggerBinaryDownload('Monitoring_Tower_Georeferenced.slpk', bytes);
    showToast('info', 'Downloaded sample .slpk — drag it onto the 3D viewport to test the Esri I3S parser.');
  };

  const handleDownloadSampleKmz = () => {
    const bytes = generateSampleKmzBytes(worldOrigin);
    triggerBinaryDownload('UAV_LiDAR_Corridor_Elevated.kmz', bytes);
    showToast('info', 'Downloaded sample .kmz — drag it onto the 3D viewport to test elevated KMZ overlays.');
  };

  const handleNavTabClick = (tab: DockTab) => {
    setActiveTab(tab);
    setDockCollapsed(false);
  };

  const handleUpdateModelLayer = (id: string, patch: Partial<ModelLayerMeta>) => {
    setModelLayers((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  };

  const handleRemoveModelLayer = (id: string) => {
    const obj = modelObjectsRef.current.get(id);
    if (obj) {
      disposeObject3D(obj);
      modelObjectsRef.current.delete(id);
    }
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
      const filename = `TerraSLPK_Flythrough_${stamp}.${result.extension}`;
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
        accept=".slpk,.kml,.kmz,.glb,.gltf,.obj"
        onChange={handleFileInputChange}
        className="hidden"
      />

      {/* Top Bar Contract: Single Row, 3 Zones separated by gap-8 */}
      <header className="relative z-30 h-13 shrink-0 px-6 bg-[#0d1118]/95 border-b border-slate-800/90 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <span
          className="text-lg font-semibold tracking-tight text-slate-50 whitespace-nowrap shrink-0"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          TerraSLPK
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
          kmlLayers={kmlLayers}
          onUpdateModelLayer={handleUpdateModelLayer}
          onRemoveModelLayer={handleRemoveModelLayer}
          onFocusModelLayer={(layer) => viewportRef.current?.focusModelById(layer.id)}
          onUpdateKmlLayer={handleUpdateKmlLayer}
          onRemoveKmlLayer={handleRemoveKmlLayer}
          onFocusKmlLayer={(layer) =>
            viewportRef.current?.focusBounds(layer.bounds, layer.verticalOffset)
          }
          onCameraPreset={(preset: CameraPreset) => viewportRef.current?.setCameraPreset(preset)}
          onZoomIn={() => viewportRef.current?.zoomBy(0.75)}
          onZoomOut={() => viewportRef.current?.zoomBy(1.32)}
          onImportClick={handleImportClick}
          onDownloadSampleSlpk={handleDownloadSampleSlpk}
          onDownloadSampleKmz={handleDownloadSampleKmz}
          onResetDemoScene={loadDemoScene}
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
              Drop Geospatial 3D Models or KML/KMZ Overlays
            </div>
            <p className="text-xs text-slate-300">
              Supports .slpk scene layer packages, .kml / .kmz elevated linework, .glb, .gltf, and .obj
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
