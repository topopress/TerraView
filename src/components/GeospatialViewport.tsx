import { useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import type {
  CameraInterpolationMode,
  CameraKeyframe,
  CameraPreset,
  CursorGeoReadout,
  ElevationProfileData,
  GeoBounds,
  GeoPoint,
  GeometryDrawTool,
  GeometryVertex,
  KmlLayerMeta,
  MeasurementResult,
  ModelLayerMeta,
  ProfilePointAnnotation,
  ProfileSamplePoint,
  SceneGeometryFeature,
  VideoExportOptions,
  VideoExportProgress,
} from '../types/geospatial';
import { compute3DDistance, localEnuToWgs84, wgs84ToLocalEnu } from '../geospatial/geoMath';
import { buildKmlOverlayGroup, disposeObject3D } from '../scene/kmlSceneBuilder';
import {
  buildCameraPathVisual,
  evaluateCameraPath,
  getCameraPathDuration,
} from '../scene/cameraPath';
import {
  buildProfile3DVisual,
  buildProfileAnnotations3DVisual,
  findNearestProfileSample,
  sampleElevationProfile,
} from '../scene/profileSampler';
import { buildSceneGeometryVisual, updateZoomScaledLabels } from '../scene/geometryBuilder';

export interface CapturedCameraState {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  thumbnail?: string;
}

export interface ExportedVideoResult {
  blob: Blob;
  extension: 'mp4' | 'webm';
  mimeType: string;
}

export interface GeospatialViewportHandle {
  setCameraPreset: (preset: CameraPreset) => void;
  zoomBy: (factor: number) => void;
  resetNorth: () => void;
  focusBounds: (bounds: GeoBounds, verticalOffset?: number) => void;
  focusModelById: (layerId: string) => void;
  focusGeometryFeature: (feature: SceneGeometryFeature) => void;
  clearMeasurement: () => void;
  clearProfile: () => void;
  undoProfilePoint: () => void;
  generateCenterProfile: () => void;
  getProfileVertices: () => [number, number, number][];
  setProfileVertices: (vertices: [number, number, number][]) => void;
  setProfileHoverSample: (sample: ProfileSamplePoint | null) => void;
  captureCurrentCamera: () => CapturedCameraState | null;
  setCameraPose: (
    position: [number, number, number],
    target: [number, number, number],
    fov?: number,
  ) => void;
  generateOrbitKeyframes: () => Omit<CameraKeyframe, 'id'>[];
  jumpToKeyframe: (keyframe: CameraKeyframe, instant?: boolean) => void;
  applyLayerOpacities: (layerOpacities: Record<string, number>) => void;
  applyCameraPathTime: (
    keyframes: CameraKeyframe[],
    timeSec: number,
    interpolation: CameraInterpolationMode,
    loop: boolean,
  ) => void;
  exportKeyframedVideo: (
    keyframes: CameraKeyframe[],
    options: VideoExportOptions,
    onProgress: (progress: VideoExportProgress) => void,
    signal: AbortSignal,
  ) => Promise<ExportedVideoResult>;
}

interface GeospatialViewportProps {
  worldOrigin: GeoPoint;
  modelLayers: ModelLayerMeta[];
  modelObjectsRef: React.MutableRefObject<Map<string, THREE.Group>>;
  kmlLayers: KmlLayerMeta[];
  showGrid: boolean;
  verticalExaggeration: number;
  autoOrbit: boolean;
  autoOrbitSpeed: number; // Signed degrees per second
  measureMode: boolean;
  geometryDrawTool: GeometryDrawTool;
  geometryFeatures: SceneGeometryFeature[];
  draftGeometryVertices: GeometryVertex[];
  highlightedGeometryId: string | null;
  profileDrawMode: boolean;
  profilePointMode: boolean;
  profileSampleCount: number;
  profileTitle: string;
  primaryCrsName: string;
  profileAnnotations: ProfilePointAnnotation[];
  profileHorizontalLength: number;
  highlightedProfilePointId: string | null;
  cameraKeyframes: CameraKeyframe[];
  showCameraPath: boolean;
  cameraInterpolation: CameraInterpolationMode;
  cameraPathLoop: boolean;
  onCursorGeoChange: (readout: CursorGeoReadout | null) => void;
  onCameraAzimuthChange: (azimuthDeg: number) => void;
  onMeasurementChange: (result: MeasurementResult | null, pendingFirstPoint: GeoPoint | null) => void;
  onProfileChange: (profile: ElevationProfileData | null, vertexCount: number) => void;
  onPlaceProfilePoint: (sample: ProfileSamplePoint) => void;
  onGeometryCanvasClick: (vertex: GeometryVertex) => void;
  onGeometryDoubleClick: () => void;
}

// Reusable scratch vectors & quaternions outside render loop (zero GC churn)
const _mouse = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _planeHit = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _box3 = new THREE.Box3();
const _boxCenter = new THREE.Vector3();
const _boxSize = new THREE.Vector3();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _instMat = new THREE.Matrix4();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _camRight = new THREE.Vector3();
const _qYaw = new THREE.Quaternion();
const _qPitch = new THREE.Quaternion();
const _qTotal = new THREE.Quaternion();
const _zoomRayDir = new THREE.Vector3();
const _zoomVec = new THREE.Vector3();
const _tmpAnchor = new THREE.Vector3();

function createVertexReticleSprite(): THREE.Sprite {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const c = size * 0.5;
    ctx.clearRect(0, 0, size, size);
    // Subtle dark halo for contrast against bright terrain/models
    ctx.beginPath();
    ctx.arc(c, c, 21, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(13, 17, 23, 0.78)';
    ctx.lineWidth = 6.5;
    ctx.stroke();

    // Crisp outer reticle ring (white so material.color tints cleanly)
    ctx.beginPath();
    ctx.arc(c, c, 21, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3.2;
    ctx.stroke();

    // Precision center dot
    ctx.beginPath();
    ctx.arc(c, c, 5.2, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    color: 0x38bdf8,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    opacity: 0.95,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.visible = false;
  sprite.renderOrder = 30;
  return sprite;
}

/**
 * Apply visibility, opacity (0% = completely invisible with no depth/shadow ghosting),
 * and optional wireframe/anisotropy/pointSize settings to a 3D model or point cloud layer group.
 */
function applyModelLayerVisuals(
  obj: THREE.Object3D,
  baseVisible: boolean,
  opacity: number,
  wireframe?: boolean,
  maxAnisotropy?: number,
  pointSize?: number,
) {
  const op = Math.max(0, Math.min(1, opacity));
  const isVisible = baseVisible && op > 0.001;
  obj.visible = isVisible;

  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      if (mesh.userData.__origCastShadow === undefined) {
        mesh.userData.__origCastShadow = mesh.castShadow;
      }
      mesh.castShadow = Boolean(mesh.userData.__origCastShadow) && op > 0.05;

      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        const std = mat as THREE.MeshStandardMaterial;
        if (wireframe !== undefined && 'wireframe' in std) {
          std.wireframe = wireframe;
        }
        const isTransparent = op < 0.999;
        std.transparent = isTransparent;
        std.opacity = op;
        std.depthWrite = !isTransparent;
        if (maxAnisotropy !== undefined && std.map) {
          std.map.anisotropy = maxAnisotropy;
        }
        std.needsUpdate = true;
      }
    } else if ((child as THREE.Points).isPoints) {
      const pts = child as THREE.Points;
      const mats = Array.isArray(pts.material) ? pts.material : [pts.material];
      for (const mat of mats) {
        const pMat = mat as THREE.PointsMaterial;
        const isTransparent = op < 0.999;
        pMat.transparent = isTransparent;
        pMat.opacity = op;
        pMat.depthWrite = !isTransparent;
        if (pointSize !== undefined && Number.isFinite(pointSize)) {
          pMat.size = Math.max(0.5, pointSize);
        }
        pMat.needsUpdate = true;
      }
    }
  });
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const GeospatialViewport = forwardRef<GeospatialViewportHandle, GeospatialViewportProps>(
  function GeospatialViewport(
    {
      worldOrigin,
      modelLayers,
      modelObjectsRef,
      kmlLayers,
      showGrid,
      verticalExaggeration,
      autoOrbit,
      autoOrbitSpeed,
      measureMode,
      geometryDrawTool,
      geometryFeatures,
      draftGeometryVertices,
      highlightedGeometryId,
      profileDrawMode,
      profilePointMode,
      profileSampleCount,
      profileTitle,
      primaryCrsName,
      profileAnnotations,
      profileHorizontalLength,
      highlightedProfilePointId,
      cameraKeyframes,
      showCameraPath,
      cameraInterpolation,
      cameraPathLoop,
      onCursorGeoChange,
      onCameraAzimuthChange,
      onMeasurementChange,
      onProfileChange,
      onPlaceProfilePoint,
      onGeometryCanvasClick,
      onGeometryDoubleClick,
    },
    ref,
  ) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const [contextLost, setContextLost] = useState(false);

    // Keep latest props in refs so WebGL mount effect never re-runs
    const worldOriginRef = useRef(worldOrigin);
    worldOriginRef.current = worldOrigin;
    const modelLayersRef = useRef(modelLayers);
    modelLayersRef.current = modelLayers;
    const verticalExagRef = useRef(verticalExaggeration);
    verticalExagRef.current = verticalExaggeration;
    const autoOrbitRef = useRef(autoOrbit);
    autoOrbitRef.current = autoOrbit;
    const autoOrbitSpeedRef = useRef(autoOrbitSpeed);
    autoOrbitSpeedRef.current = autoOrbitSpeed;
    const measureModeRef = useRef(measureMode);
    measureModeRef.current = measureMode;
    const geometryDrawToolRef = useRef(geometryDrawTool);
    geometryDrawToolRef.current = geometryDrawTool;
    const profileDrawModeRef = useRef(profileDrawMode);
    profileDrawModeRef.current = profileDrawMode;
    const profilePointModeRef = useRef(profilePointMode);
    profilePointModeRef.current = profilePointMode;
    const profileSampleCountRef = useRef(profileSampleCount);
    profileSampleCountRef.current = profileSampleCount;
    const profileTitleRef = useRef(profileTitle);
    profileTitleRef.current = profileTitle;
    const primaryCrsNameRef = useRef(primaryCrsName);
    primaryCrsNameRef.current = primaryCrsName;

    const callbacksRef = useRef({
      onCursorGeoChange,
      onCameraAzimuthChange,
      onMeasurementChange,
      onProfileChange,
      onPlaceProfilePoint,
      onGeometryCanvasClick,
      onGeometryDoubleClick,
    });
    callbacksRef.current = {
      onCursorGeoChange,
      onCameraAzimuthChange,
      onMeasurementChange,
      onProfileChange,
      onPlaceProfilePoint,
      onGeometryCanvasClick,
      onGeometryDoubleClick,
    };

    // Imperative Three.js engine refs
    const engineRef = useRef<{
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      renderer: THREE.WebGLRenderer;
      controls: OrbitControls;
      modelsRoot: THREE.Group;
      kmlRoot: THREE.Group;
      measureRoot: THREE.Group;
      geometryRoot: THREE.Group;
      profileRoot: THREE.Group;
      profileAnnotationsRoot: THREE.Group;
      cameraPathRoot: THREE.Group;
      gridGroup: THREE.Group;
      lineMaterials: LineMaterial[];
      pathLineMaterials: LineMaterial[];
      profileLineMaterials: LineMaterial[];
      geometryLineMaterials: LineMaterial[];
      profileHoverMarker: THREE.Mesh | null;
      profileVertices: THREE.Vector3[];
      profileSamples: ProfileSamplePoint[];
      resolution: THREE.Vector2;
      isSoftwareGl: boolean;
      requestRender: () => void;
      cancelCameraTransition: () => void;
      startCameraTransition: (pos: THREE.Vector3, target: THREE.Vector3) => void;
      clearMeasurementVisuals: () => void;
      rebuildProfileFromVertices: () => void;
      clearProfileVisuals: () => void;
      setSceneRadius: (radius: number) => void;
      measurePoints: { local: THREE.Vector3; geo: GeoPoint }[];
    } | null>(null);

    // One-time WebGL Scene & Renderer initialization
    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isSoftwareGl = detectSoftwareWebGL();
      const width = Math.max(container.clientWidth, 1);
      const height = Math.max(container.clientHeight, 1);

      const scene = new THREE.Scene();
      const bgHex = 0x0e141d;
      scene.background = new THREE.Color(bgHex);
      scene.fog = new THREE.FogExp2(bgHex, 0.00115);

      const camera = new THREE.PerspectiveCamera(46, width / height, 0.5, 18000);
      camera.position.set(112, 86, 128);

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.setSize(width, height);
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';

      container.appendChild(renderer.domElement);

      // Studio / Environment PBR reflections (every device for visual parity)
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envRT.texture;
      pmremGenerator.dispose();

      // Balanced 3-Point Outdoor Geospatial Lighting Rig
      const hemiLight = new THREE.HemisphereLight(0xb8dcff, 0x3b352d, 0.78);
      hemiLight.position.set(0, 260, 0);
      scene.add(hemiLight);

      const keySun = new THREE.DirectionalLight(0xfff1dc, 1.85);
      keySun.position.set(140, 210, 110);
      keySun.castShadow = !isSoftwareGl;
      keySun.shadow.mapSize.set(2048, 2048);
      keySun.shadow.camera.near = 20;
      keySun.shadow.camera.far = 650;
      keySun.shadow.camera.left = -180;
      keySun.shadow.camera.right = 180;
      keySun.shadow.camera.top = 180;
      keySun.shadow.camera.bottom = -180;
      keySun.shadow.bias = -0.0005;
      keySun.shadow.normalBias = 0.03;
      scene.add(keySun);

      const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.45);
      rimLight.position.set(-150, 95, -130);
      scene.add(rimLight);

      // Scene Layer Groups
      const modelsRoot = new THREE.Group();
      modelsRoot.name = 'models-root';
      scene.add(modelsRoot);

      const kmlRoot = new THREE.Group();
      kmlRoot.name = 'kml-root';
      scene.add(kmlRoot);

      const measureRoot = new THREE.Group();
      measureRoot.name = 'measure-root';
      scene.add(measureRoot);

      const geometryRoot = new THREE.Group();
      geometryRoot.name = 'geometry-root';
      scene.add(geometryRoot);

      const profileRoot = new THREE.Group();
      profileRoot.name = 'profile-root';
      scene.add(profileRoot);

      const profileAnnotationsRoot = new THREE.Group();
      profileAnnotationsRoot.name = 'profile-annotations-root';
      scene.add(profileAnnotationsRoot);

      const cameraPathRoot = new THREE.Group();
      cameraPathRoot.name = 'camera-path-root';
      scene.add(cameraPathRoot);

      // Geodetic Reference Grid & Cardinal North/East Datum Axes
      const gridGroup = new THREE.Group();
      gridGroup.name = 'geodetic-grid';
      const gridHelper = new THREE.GridHelper(600, 60, 0x334155, 0x1e293b);
      gridHelper.position.y = -0.15;
      const gridMats = Array.isArray(gridHelper.material)
        ? gridHelper.material
        : [gridHelper.material];
      for (const gm of gridMats) {
        gm.transparent = true;
        gm.opacity = 0.36;
        gm.depthWrite = false;
      }
      gridGroup.add(gridHelper);

      // Crisp North indicator ray (-Z) and East indicator ray (+X) on datum plane
      const northGeom = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0.05, 0),
        new THREE.Vector3(0, 0.05, -260),
      ]);
      const northRay = new THREE.Line(
        northGeom,
        new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.5 }),
      );
      gridGroup.add(northRay);

      const eastGeom = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0.05, 0),
        new THREE.Vector3(260, 0.05, 0),
      ]);
      const eastRay = new THREE.Line(
        eastGeom,
        new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.4 }),
      );
      gridGroup.add(eastRay);
      scene.add(gridGroup);

      // Highlighted vertex / point cloud reticle marker (screen-space scaled)
      const hoverReticle = createVertexReticleSprite();
      scene.add(hoverReticle);

      // Interactive OrbitControls (Touch: 1-finger Orbit, 2-finger Pan & Pinch Zoom; Mouse: Middle-drag Pan)
      // Desktop Left-drag Pivot Orbit & Wheel/Right-drag Infinite Zoom are handled by custom mouse listeners below.
      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.set(6, 4, -18);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.075;
      controls.enableZoom = true;
      controls.enableRotate = true;
      controls.enablePan = true;
      controls.screenSpacePanning = true;
      controls.minDistance = 0.0001;
      controls.maxDistance = 500000;
      controls.minPolarAngle = 0.02;
      controls.maxPolarAngle = Math.PI - 0.02;
      controls.zoomSpeed = 1.15;
      controls.rotateSpeed = 0.85;
      controls.panSpeed = 1.0;
      controls.mouseButtons = {
        LEFT: null as unknown as THREE.MOUSE,
        MIDDLE: THREE.MOUSE.PAN,
        RIGHT: null as unknown as THREE.MOUSE,
      };
      controls.touches = {
        ONE: THREE.TOUCH.ROTATE,
        TWO: THREE.TOUCH.DOLLY_PAN,
      };
      controls.update();

      // Track scene scale & dynamic frustum calibration for infinite close-up zoom
      let currentSceneRadius = 150;
      const updateDynamicNearPlane = (refDist: number) => {
        const safeDist = Math.max(0.005, refDist);
        const desiredNear = THREE.MathUtils.clamp(safeDist * 0.015, 0.001, 12);
        const desiredFar = Math.max(25000, currentSceneRadius * 45, safeDist * 40);
        if (
          Math.abs(desiredNear - camera.near) / Math.max(0.0005, camera.near) > 0.12 ||
          Math.abs(desiredFar - camera.far) / Math.max(1, camera.far) > 0.25
        ) {
          camera.near = desiredNear;
          camera.far = desiredFar;
          camera.updateProjectionMatrix();
        }
      };

      // Transition state for smoothly damped camera presets
      let transitionActive = false;
      let isUserDragging = false;
      const targetCamPos = new THREE.Vector3();
      const targetLookAt = new THREE.Vector3();
      let lastFrameTime = performance.now();

      // Coalesced on-demand renderer with Software-WebGL fence pacing
      let frameId = 0;
      let renderBusy = false;
      let renderDirty = false;
      let disposed = false;
      let lastReportedAzimuth = -999;

      const afterDraw = (cb: () => void) => {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (!gl || typeof gl.fenceSync !== 'function') {
          frameId = window.setTimeout(cb, 80);
          return;
        }
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      };

      const reportAzimuth = () => {
        camera.getWorldDirection(_camDir);
        // -Z is North (0°), +X is East (90°)
        let deg = (Math.atan2(_camDir.x, -_camDir.z) * 180) / Math.PI;
        if (deg < 0) deg += 360;
        if (Math.abs(deg - lastReportedAzimuth) >= 0.4) {
          lastReportedAzimuth = deg;
          callbacksRef.current.onCameraAzimuthChange(deg);
        }
      };

      const requestRender = () => {
        if (disposed) return;
        if (renderBusy) {
          renderDirty = true;
          return;
        }
        renderBusy = true;
        frameId = requestAnimationFrame(() => {
          if (disposed) return;
          renderDirty = false;

          const now = performance.now();
          const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
          lastFrameTime = now;

          let needsMoreFrames = false;

          if (transitionActive) {
            if (isSoftwareGl) {
              camera.position.copy(targetCamPos);
              controls.target.copy(targetLookAt);
              transitionActive = false;
            } else {
              const lambda = 7.5;
              camera.position.x = THREE.MathUtils.damp(camera.position.x, targetCamPos.x, lambda, dt);
              camera.position.y = THREE.MathUtils.damp(camera.position.y, targetCamPos.y, lambda, dt);
              camera.position.z = THREE.MathUtils.damp(camera.position.z, targetCamPos.z, lambda, dt);
              controls.target.x = THREE.MathUtils.damp(controls.target.x, targetLookAt.x, lambda, dt);
              controls.target.y = THREE.MathUtils.damp(controls.target.y, targetLookAt.y, lambda, dt);
              controls.target.z = THREE.MathUtils.damp(controls.target.z, targetLookAt.z, lambda, dt);

              if (
                camera.position.distanceTo(targetCamPos) < 0.15 &&
                controls.target.distanceTo(targetLookAt) < 0.15
              ) {
                camera.position.copy(targetCamPos);
                controls.target.copy(targetLookAt);
                transitionActive = false;
              } else {
                needsMoreFrames = true;
              }
            }
          } else if (autoOrbitRef.current && !isUserDragging && controls.enabled) {
            const angle = THREE.MathUtils.degToRad(autoOrbitSpeedRef.current) * dt;
            const ox = camera.position.x - controls.target.x;
            const oz = camera.position.z - controls.target.z;
            const cosA = Math.cos(angle);
            const sinA = Math.sin(angle);
            camera.position.x = controls.target.x + ox * cosA - oz * sinA;
            camera.position.z = controls.target.z + ox * sinA + oz * cosA;
            needsMoreFrames = true;
          }

          const prevPosX = camera.position.x;
          const prevPosY = camera.position.y;
          const prevPosZ = camera.position.z;
          controls.update();

          if (
            !isSoftwareGl &&
            controls.enableDamping &&
            (Math.abs(camera.position.x - prevPosX) > 0.002 ||
              Math.abs(camera.position.y - prevPosY) > 0.002 ||
              Math.abs(camera.position.z - prevPosZ) > 0.002)
          ) {
            needsMoreFrames = true;
          }

          // Scale all 3D geometry & profile point labels dynamically with camera zoom level
          updateZoomScaledLabels(geometryRoot, camera, resolution.y);
          updateZoomScaledLabels(profileAnnotationsRoot, camera, resolution.y);

          // Scale vertex/point cloud highlight reticle to a crisp ~16px on screen at any zoom distance
          if (hoverReticle.visible) {
            const safeH = Math.max(240, resolution.y);
            const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5);
            const reticleDist = Math.max(0.004, camera.position.distanceTo(hoverReticle.position));
            const reticleWorldSize = Math.max(
              0.001,
              (16 * 2 * reticleDist * tanHalfFov) / safeH,
            );
            hoverReticle.scale.set(reticleWorldSize, reticleWorldSize, 1);
          }

          renderer.render(scene, camera);
          reportAzimuth();

          const done = () => {
            renderBusy = false;
            if (renderDirty || needsMoreFrames) {
              requestRender();
            }
          };

          if (isSoftwareGl) afterDraw(done);
          else done();
        });
      };

      const cancelCameraTransition = () => {
        transitionActive = false;
      };

      const startCameraTransition = (pos: THREE.Vector3, target: THREE.Vector3) => {
        targetCamPos.copy(pos);
        targetLookAt.copy(target);
        transitionActive = true;
        lastFrameTime = performance.now();
        requestRender();
      };

      // Cancel scripted transitions immediately when user grabs the viewport
      const onControlStart = () => {
        transitionActive = false;
        isUserDragging = true;
      };
      const onControlEnd = () => {
        isUserDragging = false;
        if (autoOrbitRef.current) {
          lastFrameTime = performance.now();
          requestRender();
        }
      };
      const onControlChange = () => {
        updateDynamicNearPlane(camera.position.distanceTo(controls.target));
        requestRender();
      };
      controls.addEventListener('start', onControlStart);
      controls.addEventListener('end', onControlEnd);
      controls.addEventListener('change', onControlChange);

      const resolution = new THREE.Vector2(width, height);
      const measurePoints: { local: THREE.Vector3; geo: GeoPoint }[] = [];

      const clearMeasurementVisuals = () => {
        measurePoints.length = 0;
        while (measureRoot.children.length > 0) {
          const child = measureRoot.children[0];
          disposeObject3D(child);
          measureRoot.remove(child);
        }
        callbacksRef.current.onMeasurementChange(null, null);
        requestRender();
      };

      const renderMeasurementVisuals = () => {
        while (measureRoot.children.length > 0) {
          const child = measureRoot.children[0];
          disposeObject3D(child);
          measureRoot.remove(child);
        }

        for (const pt of measurePoints) {
          const marker = new THREE.Mesh(
            new THREE.SphereGeometry(0.95, 16, 16),
            new THREE.MeshBasicMaterial({ color: 0x38bdf8, depthTest: false }),
          );
          marker.position.copy(pt.local);
          marker.renderOrder = 20;
          measureRoot.add(marker);
        }

        if (measurePoints.length === 2) {
          const a = measurePoints[0].local;
          const b = measurePoints[1].local;

          const lineGeom = new LineGeometry();
          lineGeom.setPositions([a.x, a.y, a.z, b.x, b.y, b.z]);
          const lineMat = new LineMaterial({
            color: 0x38bdf8,
            linewidth: 3,
            depthTest: false,
            resolution: resolution.clone(),
          });
          const measureLine = new Line2(lineGeom, lineMat);
          measureLine.renderOrder = 19;
          measureRoot.add(measureLine);

          // Dashed elevation delta right-triangle
          const corner = new THREE.Vector3(b.x, a.y, b.z);
          const triGeom = new THREE.BufferGeometry().setFromPoints([a, corner, b]);
          const triLine = new THREE.Line(
            triGeom,
            new THREE.LineBasicMaterial({
              color: 0xf59e0b,
              transparent: true,
              opacity: 0.78,
              depthTest: false,
            }),
          );
          triLine.renderOrder = 18;
          measureRoot.add(triLine);
        }

        requestRender();
      };

      const profileVertices: THREE.Vector3[] = [];

      const clearProfileVisuals = () => {
        profileVertices.length = 0;
        while (profileRoot.children.length > 0) {
          const child = profileRoot.children[0];
          disposeObject3D(child);
          profileRoot.remove(child);
        }
        if (engineRef.current) {
          engineRef.current.profileLineMaterials = [];
          engineRef.current.profileHoverMarker = null;
          engineRef.current.profileSamples = [];
        }
        callbacksRef.current.onProfileChange(null, 0);
        requestRender();
      };

      const rebuildProfileFromVertices = () => {
        while (profileRoot.children.length > 0) {
          const child = profileRoot.children[0];
          disposeObject3D(child);
          profileRoot.remove(child);
        }
        if (engineRef.current) {
          engineRef.current.profileLineMaterials = [];
          engineRef.current.profileHoverMarker = null;
          engineRef.current.profileSamples = [];
        }

        if (profileVertices.length === 0) {
          callbacksRef.current.onProfileChange(null, 0);
          requestRender();
          return;
        }

        const exag = Math.max(0.01, verticalExagRef.current);

        if (profileVertices.length === 1) {
          const v = profileVertices[0];
          const startMarker = new THREE.Mesh(
            new THREE.SphereGeometry(0.95, 16, 16),
            new THREE.MeshBasicMaterial({ color: 0x34d399, depthTest: false }),
          );
          startMarker.position.set(v.x, v.y * exag + 0.15, v.z);
          startMarker.renderOrder = 21;
          profileRoot.add(startMarker);
          callbacksRef.current.onProfileChange(null, 1);
          requestRender();
          return;
        }

        const sampled = sampleElevationProfile(
          profileVertices,
          modelsRoot,
          worldOriginRef.current,
          exag,
          profileSampleCountRef.current,
          profileTitleRef.current,
          primaryCrsNameRef.current,
        );

        if (sampled) {
          const built = buildProfile3DVisual(sampled, exag, resolution);
          profileRoot.add(built.group);
          if (engineRef.current) {
            engineRef.current.profileLineMaterials = built.lineMaterials;
            engineRef.current.profileHoverMarker = built.hoverMarker;
            engineRef.current.profileSamples = sampled.samples;
          }
          callbacksRef.current.onProfileChange(sampled, profileVertices.length);
        } else {
          callbacksRef.current.onProfileChange(null, profileVertices.length);
        }
        requestRender();
      };

      engineRef.current = {
        scene,
        camera,
        renderer,
        controls,
        modelsRoot,
        kmlRoot,
        measureRoot,
        geometryRoot,
        profileRoot,
        profileAnnotationsRoot,
        cameraPathRoot,
        gridGroup,
        lineMaterials: [],
        pathLineMaterials: [],
        profileLineMaterials: [],
        geometryLineMaterials: [],
        profileHoverMarker: null,
        profileVertices,
        profileSamples: [],
        resolution,
        isSoftwareGl,
        requestRender,
        cancelCameraTransition,
        startCameraTransition,
        clearMeasurementVisuals,
        rebuildProfileFromVertices,
        clearProfileVisuals,
        setSceneRadius: (radius: number) => {
          currentSceneRadius = Math.max(15, radius);
        },
        measurePoints,
      };

      // Vertex / point cloud hover picking + infinite cursor-anchored zoom + pivot orbit state
      let lastRaycastMs = 0;
      let pointerDownPos = { x: 0, y: 0 };
      let lastHoverClientPos = { x: -9999, y: -9999 };
      let highlightedVertex: THREE.Vector3 | null = null;
      let lastHoverLabel: string | undefined;

      // Active left-drag pivot orbit state
      let isLeftOrbiting = false;
      let hasOrbitDragged = false;
      let lastOrbitPointer = { x: 0, y: 0 };
      const activeOrbitPivot = new THREE.Vector3();

      // Active right-drag infinite zoom state
      let isRightZooming = false;
      let lastRightZoomY = 0;
      const activeZoomAnchor = new THREE.Vector3();
      const activeZoomRayDir = new THREE.Vector3();
      let activeZoomHasModelAnchor = false;

      const isObjectVisibleInHierarchy = (obj: THREE.Object3D): boolean => {
        let cur: THREE.Object3D | null = obj;
        while (cur) {
          if (!cur.visible) return false;
          cur = cur.parent;
        }
        return true;
      };

      const computeCursorRayDir = (clientX: number, clientY: number, out: THREE.Vector3): boolean => {
        const rect = renderer.domElement.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return false;
        _mouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        _mouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;
        _raycaster.setFromCamera(_mouse, camera);
        out.copy(_raycaster.ray.direction).normalize();
        return true;
      };

      const extractNearestMeshVertex = (hit: THREE.Intersection): THREE.Vector3 => {
        const mesh = hit.object as THREE.Mesh;
        const posAttr = mesh.geometry?.getAttribute('position');
        const face = hit.face;
        if (!posAttr || !face) {
          return hit.point.clone();
        }
        _vA.fromBufferAttribute(posAttr, face.a);
        _vB.fromBufferAttribute(posAttr, face.b);
        _vC.fromBufferAttribute(posAttr, face.c);

        if ((mesh as THREE.InstancedMesh).isInstancedMesh && hit.instanceId !== undefined) {
          (mesh as THREE.InstancedMesh).getMatrixAt(hit.instanceId, _instMat);
          _vA.applyMatrix4(_instMat);
          _vB.applyMatrix4(_instMat);
          _vC.applyMatrix4(_instMat);
        }

        _vA.applyMatrix4(mesh.matrixWorld);
        _vB.applyMatrix4(mesh.matrixWorld);
        _vC.applyMatrix4(mesh.matrixWorld);

        const dA = _vA.distanceToSquared(hit.point);
        const dB = _vB.distanceToSquared(hit.point);
        const dC = _vC.distanceToSquared(hit.point);
        if (dA <= dB && dA <= dC) return _vA.clone();
        if (dB <= dC) return _vB.clone();
        return _vC.clone();
      };

      const extractPointCloudVertex = (hit: THREE.Intersection): THREE.Vector3 => {
        const pts = hit.object as THREE.Points;
        const posAttr = pts.geometry?.getAttribute('position');
        if (posAttr && hit.index !== undefined && hit.index < posAttr.count) {
          _vA.fromBufferAttribute(posAttr, hit.index).applyMatrix4(pts.matrixWorld);
          return _vA.clone();
        }
        return hit.point.clone();
      };

      const raycastAtClientPos = (
        clientX: number,
        clientY: number,
      ): {
        point: THREE.Vector3;
        vertexPoint: THREE.Vector3 | null;
        isModelHit: boolean;
        isPointCloud: boolean;
        label?: string;
      } | null => {
        const rect = renderer.domElement.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return null;
        _mouse.x = ((clientX - rect.left) / rect.width) * 2 - 1;
        _mouse.y = -((clientY - rect.top) / rect.height) * 2 + 1;
        _raycaster.setFromCamera(_mouse, camera);

        // Adaptive screen-space threshold for point clouds (~9px pick radius at any zoom distance)
        const refDist = Math.max(
          0.02,
          highlightedVertex
            ? Math.min(
                camera.position.distanceTo(highlightedVertex),
                camera.position.distanceTo(controls.target),
              )
            : camera.position.distanceTo(controls.target),
        );
        const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5);
        const worldPerPx = (2 * refDist * tanHalfFov) / Math.max(240, rect.height);
        _raycaster.params.Points.threshold = Math.max(0.002, worldPerPx * 9.5);

        let hits = _raycaster.intersectObjects(modelsRoot.children, true);

        // If no hit and a point cloud is farther away than current target distance, widen threshold once
        if (hits.length === 0) {
          let maxCloudDist = 0;
          modelsRoot.traverse((child) => {
            if ((child as THREE.Points).isPoints && isObjectVisibleInHierarchy(child)) {
              const sphere = (child as THREE.Points).geometry.boundingSphere;
              if (sphere) {
                _vA.copy(sphere.center).applyMatrix4(child.matrixWorld);
                const d = camera.position.distanceTo(_vA);
                if (d > maxCloudDist) maxCloudDist = d;
              }
            }
          });
          if (maxCloudDist > refDist * 1.4) {
            const farWorldPerPx = (2 * maxCloudDist * tanHalfFov) / Math.max(240, rect.height);
            _raycaster.params.Points.threshold = Math.max(0.005, farWorldPerPx * 10.5);
            hits = _raycaster.intersectObjects(modelsRoot.children, true);
          }
        }

        // Filter to truly visible mesh/point hits
        const visibleHits: THREE.Intersection[] = [];
        for (const hit of hits) {
          if (isObjectVisibleInHierarchy(hit.object)) {
            visibleHits.push(hit);
          }
        }

        if (visibleHits.length > 0) {
          let chosen = visibleHits[0];

          // When hitting a dense point cloud, prefer the point visually closest to the cursor ray
          // among hits near the frontmost surface layer so targeting feels razor-sharp.
          if ((chosen.object as THREE.Points).isPoints) {
            const frontDist = chosen.distance;
            const depthWindow = Math.max(0.03, frontDist * 0.045);
            let bestScore = (chosen.distanceToRay ?? 0) / Math.max(1e-4, chosen.distance);
            for (let i = 1; i < visibleHits.length; i++) {
              const cand = visibleHits[i];
              if (cand.distance > frontDist + depthWindow) break;
              if (!(cand.object as THREE.Points).isPoints) continue;
              const score = (cand.distanceToRay ?? 0) / Math.max(1e-4, cand.distance);
              if (score < bestScore) {
                bestScore = score;
                chosen = cand;
              }
            }
          }

          const isPointCloud = Boolean((chosen.object as THREE.Points).isPoints);
          const vertexPoint = isPointCloud
            ? extractPointCloudVertex(chosen)
            : extractNearestMeshVertex(chosen);

          return {
            point: isPointCloud ? vertexPoint.clone() : chosen.point.clone(),
            vertexPoint,
            isModelHit: true,
            isPointCloud,
            label: (chosen.object.userData.layerName as string) || chosen.object.name || undefined,
          };
        }

        if (_raycaster.ray.intersectPlane(_groundPlane, _planeHit)) {
          if (_planeHit.lengthSq() < 25_000_000) {
            return {
              point: _planeHit.clone(),
              vertexPoint: null,
              isModelHit: false,
              isPointCloud: false,
              label: 'Datum Plane',
            };
          }
        }
        return null;
      };

      const setReticleState = (pos: THREE.Vector3 | null, locked: boolean) => {
        if (!pos) {
          if (hoverReticle.visible) {
            hoverReticle.visible = false;
            requestRender();
          }
          return;
        }
        hoverReticle.position.copy(pos);
        (hoverReticle.material as THREE.SpriteMaterial).color.setHex(locked ? 0xfbbf24 : 0x38bdf8);
        hoverReticle.visible = true;
        requestRender();
      };

      /**
       * Infinite cursor-anchored zoom around a highlighted model vertex / point cloud point.
       * Uses exact homothety around `anchor` so the targeted vertex stays pinned under the mouse cursor,
       * dynamically shrinks camera.near down to millimeter precision, and transitions seamlessly into
       * forward fly-through if the user continues zooming in past the point so zoom never stalls.
       */
      const applyInfiniteZoom = (
        step: number,
        anchor: THREE.Vector3,
        rayDir: THREE.Vector3,
      ) => {
        if (Math.abs(step) < 1e-5) return;
        transitionActive = false;

        const dAnchor = camera.position.distanceTo(anchor);
        const factor = Math.pow(0.84, step);

        if (step > 0) {
          // Zooming IN
          if (dAnchor > 0.04) {
            // Pure cursor-anchored zoom toward highlighted vertex/point
            camera.position.sub(anchor).multiplyScalar(factor).add(anchor);
            controls.target.sub(anchor).multiplyScalar(factor).add(anchor);
          } else {
            // Infinite fly-through once right at the point (never hits a brick wall!)
            const flyDist = Math.max(0.02, Math.min(2.5, currentSceneRadius * 0.0012)) * step;
            _zoomVec.copy(rayDir).multiplyScalar(flyDist);
            camera.position.add(_zoomVec);
            controls.target.add(_zoomVec);
            anchor.add(_zoomVec);
          }
        } else {
          // Zooming OUT
          if (dAnchor < 0.05) {
            const retreatDist = Math.max(0.06, Math.min(3.0, currentSceneRadius * 0.0018)) * -step;
            _zoomVec.copy(rayDir).multiplyScalar(-retreatDist);
            camera.position.add(_zoomVec);
          } else {
            camera.position.sub(anchor).multiplyScalar(factor).add(anchor);
            controls.target.sub(anchor).multiplyScalar(factor).add(anchor);
          }
        }

        // Prevent controls.target from collapsing onto camera.position (keeps OrbitControls direction valid)
        const targetDist = camera.position.distanceTo(controls.target);
        if (targetDist < 0.015) {
          camera.getWorldDirection(_camDir);
          controls.target.copy(camera.position).addScaledVector(_camDir, 0.15);
        }

        const nextRefDist = Math.min(
          camera.position.distanceTo(anchor),
          camera.position.distanceTo(controls.target),
        );
        updateDynamicNearPlane(Math.max(0.005, nextRefDist));
        camera.lookAt(controls.target);
        camera.updateMatrixWorld();
        requestRender();
      };

      let wheelUnlockTimer = 0;

      const onWheel = (ev: WheelEvent) => {
        if (!controls.enabled) return;
        ev.preventDefault();
        // Prevent OrbitControls' bubble-phase wheel listener from double-zooming while keeping touch pinch zoom enabled
        ev.stopImmediatePropagation();

        const hasRay = computeCursorRayDir(ev.clientX, ev.clientY, _zoomRayDir);
        if (!hasRay) return;

        // Refresh highlighted vertex/point if cursor moved since last hover pick
        const moved = Math.hypot(
          ev.clientX - lastHoverClientPos.x,
          ev.clientY - lastHoverClientPos.y,
        );
        if (moved > 3 || !highlightedVertex) {
          const hit = raycastAtClientPos(ev.clientX, ev.clientY);
          lastHoverClientPos = { x: ev.clientX, y: ev.clientY };
          highlightedVertex = hit?.vertexPoint ? hit.vertexPoint.clone() : null;
          lastHoverLabel = hit?.label;
          setReticleState(highlightedVertex, Boolean(highlightedVertex));
        } else if (highlightedVertex) {
          setReticleState(highlightedVertex, true);
        }

        // Normalize wheel delta cleanly across standard mice & smooth trackpads
        const absY = Math.abs(ev.deltaY);
        const normStep = ev.deltaMode === 1 ? absY * 0.35 : absY / 100;
        const step = -Math.sign(ev.deltaY) * Math.min(1.6, Math.max(0.16, normStep));

        if (highlightedVertex) {
          _tmpAnchor.copy(highlightedVertex);
          applyInfiniteZoom(step, _tmpAnchor, _zoomRayDir);
        } else {
          // Virtual anchor along cursor ray when scrolling over empty space
          const fallbackDist = Math.max(1.0, camera.position.distanceTo(controls.target));
          _tmpAnchor.copy(camera.position).addScaledVector(_zoomRayDir, fallbackDist);
          applyInfiniteZoom(step, _tmpAnchor, _zoomRayDir);
        }

        window.clearTimeout(wheelUnlockTimer);
        wheelUnlockTimer = window.setTimeout(() => {
          if (!isLeftOrbiting && !isRightZooming && highlightedVertex) {
            setReticleState(highlightedVertex, false);
          }
        }, 320);
      };

      const onWindowPointerMove = (ev: PointerEvent) => {
        if (isLeftOrbiting && controls.enabled) {
          const totalMoved = Math.hypot(
            ev.clientX - pointerDownPos.x,
            ev.clientY - pointerDownPos.y,
          );
          if (!hasOrbitDragged && totalMoved < 3) {
            return;
          }
          hasOrbitDragged = true;

          const dx = ev.clientX - lastOrbitPointer.x;
          const dy = ev.clientY - lastOrbitPointer.y;
          lastOrbitPointer = { x: ev.clientX, y: ev.clientY };

          if (dx === 0 && dy === 0) return;

          const h = Math.max(200, renderer.domElement.clientHeight);
          const yaw = -(2 * Math.PI * dx * controls.rotateSpeed) / h;
          const pitch = -(2 * Math.PI * dy * controls.rotateSpeed) / h;

          // Clamp pitch against polar limits so camera never flips upside-down
          _camDir.subVectors(controls.target, camera.position).normalize();
          const currPolar = Math.acos(THREE.MathUtils.clamp(-_camDir.y, -1, 1));
          const nextPolar = THREE.MathUtils.clamp(
            currPolar + pitch,
            controls.minPolarAngle,
            controls.maxPolarAngle,
          );
          const clampedPitch = nextPolar - currPolar;

          _camRight.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
          _qYaw.setFromAxisAngle(_worldUp, yaw);
          _qPitch.setFromAxisAngle(_camRight, clampedPitch);
          _qTotal.multiplyQuaternions(_qYaw, _qPitch);

          // Rotate BOTH camera.position and controls.target rigidly around activeOrbitPivot
          // -> zero camera jump on start, and the highlighted vertex/point stays nailed as the orbit pivot!
          camera.position.sub(activeOrbitPivot).applyQuaternion(_qTotal).add(activeOrbitPivot);
          controls.target.sub(activeOrbitPivot).applyQuaternion(_qTotal).add(activeOrbitPivot);
          camera.up.set(0, 1, 0);
          camera.lookAt(controls.target);
          camera.updateMatrixWorld();

          updateDynamicNearPlane(camera.position.distanceTo(activeOrbitPivot));
          requestRender();
          return;
        }

        if (isRightZooming && controls.enabled) {
          const dy = ev.clientY - lastRightZoomY;
          lastRightZoomY = ev.clientY;
          if (dy === 0) return;
          // Drag UP zooms IN, drag DOWN zooms OUT (matches standard 3D viewport convention)
          const step = -dy / 48;
          applyInfiniteZoom(step, activeZoomAnchor, activeZoomRayDir);
        }
      };

      const endCustomDrag = () => {
        if (isLeftOrbiting || isRightZooming) {
          isLeftOrbiting = false;
          isRightZooming = false;
          isUserDragging = false;
          window.removeEventListener('pointermove', onWindowPointerMove);
          window.removeEventListener('pointerup', onWindowPointerUp);
          window.removeEventListener('pointercancel', onWindowPointerUp);
          // Restore reticle back to hover cyan color
          if (highlightedVertex) {
            setReticleState(highlightedVertex, false);
          } else {
            setReticleState(null, false);
          }
          if (autoOrbitRef.current) {
            lastFrameTime = performance.now();
            requestRender();
          }
        }
      };

      const onWindowPointerUp = () => {
        endCustomDrag();
      };

      const onPointerMove = (ev: PointerEvent) => {
        // Touch gestures are handled natively by OrbitControls (1-finger orbit, 2-finger pan/pinch)
        if (ev.pointerType === 'touch') return;
        // Skip expensive hover raycasting during active camera drags
        if (isLeftOrbiting || isRightZooming || isUserDragging) return;

        const now = performance.now();
        if (now - lastRaycastMs < 32) return;
        lastRaycastMs = now;

        const hit = raycastAtClientPos(ev.clientX, ev.clientY);
        lastHoverClientPos = { x: ev.clientX, y: ev.clientY };

        if (!hit) {
          highlightedVertex = null;
          lastHoverLabel = undefined;
          setReticleState(null, false);
          callbacksRef.current.onCursorGeoChange(null);
          return;
        }

        highlightedVertex = hit.vertexPoint ? hit.vertexPoint.clone() : null;
        lastHoverLabel = hit.label;
        setReticleState(highlightedVertex, false);

        const exag = Math.max(0.01, verticalExagRef.current);
        const telemetryPt = hit.vertexPoint ?? hit.point;
        const unexagY = telemetryPt.y / exag;
        const geo = localEnuToWgs84(
          { x: telemetryPt.x, y: unexagY, z: telemetryPt.z },
          worldOriginRef.current,
        );
        callbacksRef.current.onCursorGeoChange({
          lat: geo.lat,
          lon: geo.lon,
          alt: geo.alt,
          east: telemetryPt.x,
          north: -telemetryPt.z,
          hitLabel: lastHoverLabel,
        });
      };

      const onPointerDown = (ev: PointerEvent) => {
        pointerDownPos = { x: ev.clientX, y: ev.clientY };
        if (!controls.enabled) return;
        // Let OrbitControls handle all touch gestures (1-finger orbit, 2-finger pan & pinch zoom)
        if (ev.pointerType === 'touch') return;

        if (ev.button === 0) {
          // Left-drag: Orbit around the highlighted model vertex or point cloud point
          const moved = Math.hypot(
            ev.clientX - lastHoverClientPos.x,
            ev.clientY - lastHoverClientPos.y,
          );
          if (moved > 3 || !highlightedVertex) {
            const hit = raycastAtClientPos(ev.clientX, ev.clientY);
            lastHoverClientPos = { x: ev.clientX, y: ev.clientY };
            highlightedVertex = hit?.vertexPoint ? hit.vertexPoint.clone() : null;
            lastHoverLabel = hit?.label;
          }

          if (highlightedVertex) {
            activeOrbitPivot.copy(highlightedVertex);
            setReticleState(activeOrbitPivot, true);
          } else {
            activeOrbitPivot.copy(controls.target);
          }

          isLeftOrbiting = true;
          hasOrbitDragged = false;
          isUserDragging = true;
          transitionActive = false;
          lastOrbitPointer = { x: ev.clientX, y: ev.clientY };
          window.addEventListener('pointermove', onWindowPointerMove);
          window.addEventListener('pointerup', onWindowPointerUp);
          window.addEventListener('pointercancel', onWindowPointerUp);
        } else if (ev.button === 2) {
          // Right-drag: Infinite zoom centered on highlighted vertex / point cloud point
          const hasRay = computeCursorRayDir(ev.clientX, ev.clientY, activeZoomRayDir);
          if (!hasRay) return;

          const moved = Math.hypot(
            ev.clientX - lastHoverClientPos.x,
            ev.clientY - lastHoverClientPos.y,
          );
          if (moved > 3 || !highlightedVertex) {
            const hit = raycastAtClientPos(ev.clientX, ev.clientY);
            lastHoverClientPos = { x: ev.clientX, y: ev.clientY };
            highlightedVertex = hit?.vertexPoint ? hit.vertexPoint.clone() : null;
            lastHoverLabel = hit?.label;
          }

          if (highlightedVertex) {
            activeZoomAnchor.copy(highlightedVertex);
            activeZoomHasModelAnchor = true;
            setReticleState(activeZoomAnchor, true);
          } else {
            const fallbackDist = Math.max(1.0, camera.position.distanceTo(controls.target));
            activeZoomAnchor.copy(camera.position).addScaledVector(activeZoomRayDir, fallbackDist);
            activeZoomHasModelAnchor = false;
          }

          isRightZooming = true;
          isUserDragging = true;
          transitionActive = false;
          lastRightZoomY = ev.clientY;
          window.addEventListener('pointermove', onWindowPointerMove);
          window.addEventListener('pointerup', onWindowPointerUp);
          window.addEventListener('pointercancel', onWindowPointerUp);
          if (activeZoomHasModelAnchor) {
            requestRender();
          }
        }
      };

      const onPointerUp = (ev: PointerEvent) => {
        if (
          !measureModeRef.current &&
          !profileDrawModeRef.current &&
          !profilePointModeRef.current &&
          geometryDrawToolRef.current === 'none'
        ) {
          return;
        }
        if (ev.button !== 0) return;
        // Ignore drags (orbiting)
        if (Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y) > 5) {
          return;
        }
        const hit = raycastAtClientPos(ev.clientX, ev.clientY);
        if (!hit) return;

        const clickPt = hit.isPointCloud && hit.vertexPoint ? hit.vertexPoint : hit.point;
        const exag = Math.max(0.01, verticalExagRef.current);

        if (geometryDrawToolRef.current !== 'none') {
          const unexagY = clickPt.y / exag;
          const geo = localEnuToWgs84(
            { x: clickPt.x, y: unexagY, z: clickPt.z },
            worldOriginRef.current,
          );
          callbacksRef.current.onGeometryCanvasClick({
            local: [clickPt.x, unexagY, clickPt.z],
            geo,
          });
          return;
        }

        if (profilePointModeRef.current) {
          const samples = engineRef.current?.profileSamples ?? [];
          const snapped = findNearestProfileSample(samples, clickPt.x, clickPt.z);
          if (snapped) {
            callbacksRef.current.onPlaceProfilePoint(snapped);
          }
          return;
        }

        if (profileDrawModeRef.current) {
          profileVertices.push(new THREE.Vector3(clickPt.x, clickPt.y / exag, clickPt.z));
          rebuildProfileFromVertices();
          return;
        }

        const geo = localEnuToWgs84(
          { x: clickPt.x, y: clickPt.y / exag, z: clickPt.z },
          worldOriginRef.current,
        );

        if (measurePoints.length >= 2) {
          measurePoints.length = 0;
        }
        measurePoints.push({ local: clickPt.clone(), geo });
        renderMeasurementVisuals();

        if (measurePoints.length === 1) {
          callbacksRef.current.onMeasurementChange(null, geo);
        } else if (measurePoints.length === 2) {
          const pA = measurePoints[0];
          const pB = measurePoints[1];
          const dist = compute3DDistance(pA.geo, pB.geo);
          callbacksRef.current.onMeasurementChange(
            {
              pointA: pA.geo,
              pointB: pB.geo,
              localA: [pA.local.x, pA.local.y, pA.local.z],
              localB: [pB.local.x, pB.local.y, pB.local.z],
              slopeDistance: dist.slope,
              horizontalDistance: dist.horizontal,
              deltaElevation: dist.deltaAlt,
              bearingDeg: dist.bearingDeg,
            },
            null,
          );
        }
      };

      const onPointerLeave = () => {
        if (!isLeftOrbiting && !isRightZooming) {
          highlightedVertex = null;
          setReticleState(null, false);
        }
        callbacksRef.current.onCursorGeoChange(null);
      };

      const onContextLost = (ev: Event) => {
        ev.preventDefault();
        setContextLost(true);
      };
      const onContextRestored = () => {
        setContextLost(false);
        requestRender();
      };

      const onDoubleClick = () => {
        if (geometryDrawToolRef.current === 'line' || geometryDrawToolRef.current === 'polygon') {
          callbacksRef.current.onGeometryDoubleClick();
        }
      };

      const onMouseDown = (ev: MouseEvent) => {
        // Prevent Windows/Linux browser middle-click autoscroll indicator when panning
        if (ev.button === 1) {
          ev.preventDefault();
        }
      };

      const onContextMenu = (ev: MouseEvent) => {
        ev.preventDefault();
      };

      const canvas = renderer.domElement;
      canvas.style.touchAction = 'none';
      canvas.addEventListener('mousedown', onMouseDown);
      canvas.addEventListener('contextmenu', onContextMenu);
      canvas.addEventListener('wheel', onWheel, { passive: false, capture: true });
      canvas.addEventListener('pointermove', onPointerMove);
      canvas.addEventListener('pointerdown', onPointerDown);
      canvas.addEventListener('pointerup', onPointerUp);
      canvas.addEventListener('pointerleave', onPointerLeave);
      canvas.addEventListener('dblclick', onDoubleClick);
      canvas.addEventListener('webglcontextlost', onContextLost);
      canvas.addEventListener('webglcontextrestored', onContextRestored);

      const onTextureLoaded = () => requestRender();
      window.addEventListener('terra:texture-loaded', onTextureLoaded);

      // Resize observer
      const resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const w = Math.max(entry.contentRect.width, 1);
          const h = Math.max(entry.contentRect.height, 1);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
          resolution.set(w, h);
          if (engineRef.current) {
            for (const mat of engineRef.current.lineMaterials) {
              mat.resolution.set(w, h);
            }
            for (const mat of engineRef.current.pathLineMaterials) {
              mat.resolution.set(w, h);
            }
            for (const mat of engineRef.current.profileLineMaterials) {
              mat.resolution.set(w, h);
            }
            for (const mat of engineRef.current.geometryLineMaterials) {
              mat.resolution.set(w, h);
            }
          }
          requestRender();
        }
      });
      resizeObserver.observe(container);

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }
      requestRender();

      return () => {
        disposed = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        resizeObserver.disconnect();
        window.removeEventListener('terra:texture-loaded', onTextureLoaded);
        controls.removeEventListener('start', onControlStart);
        controls.removeEventListener('end', onControlEnd);
        controls.removeEventListener('change', onControlChange);
        controls.dispose();

        window.clearTimeout(wheelUnlockTimer);
        endCustomDrag();
        canvas.removeEventListener('mousedown', onMouseDown);
        canvas.removeEventListener('contextmenu', onContextMenu);
        canvas.removeEventListener('wheel', onWheel, { capture: true });
        canvas.removeEventListener('pointermove', onPointerMove);
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('pointerup', onPointerUp);
        canvas.removeEventListener('pointerleave', onPointerLeave);
        canvas.removeEventListener('dblclick', onDoubleClick);
        canvas.removeEventListener('webglcontextlost', onContextLost);
        canvas.removeEventListener('webglcontextrestored', onContextRestored);

        disposeObject3D(hoverReticle);
        disposeObject3D(kmlRoot);
        disposeObject3D(measureRoot);
        disposeObject3D(geometryRoot);
        disposeObject3D(profileRoot);
        disposeObject3D(profileAnnotationsRoot);
        disposeObject3D(cameraPathRoot);
        disposeObject3D(gridGroup);
        envRT.dispose();
        renderer.dispose();
        if (canvas.parentElement === container) {
          container.removeChild(canvas);
        }
        engineRef.current = null;
      };
    }, []);

    // Sync 3D Model Layers into scene (visibility, opacity, wireframe, vertical datum offset, vertical exaggeration)
    useEffect(() => {
      const engine = engineRef.current;
      if (!engine) return;

      const activeIds = new Set(modelLayers.map((m) => m.id));

      // Remove deleted models from scene
      for (let i = engine.modelsRoot.children.length - 1; i >= 0; i--) {
        const child = engine.modelsRoot.children[i];
        const layerId = child.userData.__layerId as string | undefined;
        if (layerId && !activeIds.has(layerId)) {
          engine.modelsRoot.remove(child);
        }
      }

      // Add or update active models
      for (const meta of modelLayers) {
        const obj = modelObjectsRef.current.get(meta.id);
        if (!obj) continue;
        obj.userData.__layerId = meta.id;
        obj.name = meta.name;
        obj.traverse((child) => {
          if ((child as THREE.Mesh).isMesh || (child as THREE.Points).isPoints) {
            child.userData.layerName = meta.name;
          }
        });

        if (obj.parent !== engine.modelsRoot) {
          engine.modelsRoot.add(obj);
        }

        obj.scale.set(1, verticalExaggeration, 1);
        obj.position.y = meta.verticalOffset * verticalExaggeration;

        applyModelLayerVisuals(
          obj,
          meta.visible,
          meta.opacity,
          meta.wireframe,
          engine.renderer.capabilities.getMaxAnisotropy(),
          meta.pointSize,
        );
      }

      engine.requestRender();
    }, [modelLayers, modelObjectsRef, verticalExaggeration]);

    // Sync KML / KMZ Elevated Linework Overlays into scene
    useEffect(() => {
      const engine = engineRef.current;
      if (!engine) return;

      // Clean previous KML visuals
      while (engine.kmlRoot.children.length > 0) {
        const child = engine.kmlRoot.children[0];
        disposeObject3D(child);
        engine.kmlRoot.remove(child);
      }
      engine.lineMaterials = [];

      for (const kml of kmlLayers) {
        if (!kml.visible || kml.opacity <= 0.001) continue;
        const built = buildKmlOverlayGroup(
          kml,
          worldOrigin,
          engine.modelsRoot,
          verticalExaggeration,
          engine.resolution,
        );
        engine.kmlRoot.add(built.group);
        engine.lineMaterials.push(...built.lineMaterials);
      }

      engine.requestRender();
    }, [kmlLayers, modelLayers, worldOrigin, verticalExaggeration]);

    // Sync Geodetic Grid visibility
    useEffect(() => {
      const engine = engineRef.current;
      if (!engine) return;
      engine.gridGroup.visible = showGrid;
      engine.requestRender();
    }, [showGrid]);

    // Kick off render loop when Automatic Orbit is enabled
    useEffect(() => {
      const engine = engineRef.current;
      if (!engine || !autoOrbit) return;
      engine.requestRender();
    }, [autoOrbit, autoOrbitSpeed]);

    // Sync 3D Camera Flight Path Preview
    useEffect(() => {
      const engine = engineRef.current;
      if (!engine) return;

      while (engine.cameraPathRoot.children.length > 0) {
        const child = engine.cameraPathRoot.children[0];
        disposeObject3D(child);
        engine.cameraPathRoot.remove(child);
      }
      engine.pathLineMaterials = [];

      if (showCameraPath && cameraKeyframes.length > 0) {
        const built = buildCameraPathVisual(
          cameraKeyframes,
          cameraInterpolation,
          cameraPathLoop,
          engine.resolution,
        );
        engine.cameraPathRoot.add(built.group);
        engine.pathLineMaterials = built.lineMaterials;
      }
      engine.cameraPathRoot.visible = showCameraPath;
      engine.requestRender();
    }, [cameraKeyframes, showCameraPath, cameraInterpolation, cameraPathLoop]);

    // Re-sample active 3D profile when resolution, exaggeration, origin, or models change
    useEffect(() => {
      const engine = engineRef.current;
      if (!engine || engine.profileVertices.length < 2) return;
      engine.rebuildProfileFromVertices();
    }, [profileSampleCount, verticalExaggeration, worldOrigin, modelLayers]);

    // Sync 3D pin markers & floating name badges for user-placed profile annotations
    useEffect(() => {
      const engine = engineRef.current;
      if (!engine) return;
      while (engine.profileAnnotationsRoot.children.length > 0) {
        const child = engine.profileAnnotationsRoot.children[0];
        disposeObject3D(child);
        engine.profileAnnotationsRoot.remove(child);
      }
      if (profileAnnotations.length > 0) {
        const built = buildProfileAnnotations3DVisual(
          profileAnnotations,
          profileHorizontalLength,
          verticalExaggeration,
          highlightedProfilePointId,
        );
        engine.profileAnnotationsRoot.add(built);
      }
      engine.requestRender();
    }, [profileAnnotations, profileHorizontalLength, verticalExaggeration, highlightedProfilePointId]);

    // Sync user-drawn 3D Geometry Features (Points, Lines, Polygons + floating name labels) and active draft
    useEffect(() => {
      const engine = engineRef.current;
      if (!engine) return;
      while (engine.geometryRoot.children.length > 0) {
        const child = engine.geometryRoot.children[0];
        disposeObject3D(child);
        engine.geometryRoot.remove(child);
      }
      engine.geometryLineMaterials = [];

      if (geometryFeatures.length > 0 || draftGeometryVertices.length > 0) {
        _box3.makeEmpty();
        engine.modelsRoot.traverse((child) => {
          if (((child as THREE.Mesh).isMesh || (child as THREE.Points).isPoints) && child.visible) {
            _box3.expandByObject(child);
          }
        });
        let sceneRadius = 110;
        if (!_box3.isEmpty()) {
          _box3.getSize(_boxSize);
          sceneRadius = Math.max(20, _boxSize.length() * 0.45);
        }

        const built = buildSceneGeometryVisual(
          geometryFeatures,
          geometryDrawTool,
          draftGeometryVertices,
          verticalExaggeration,
          engine.resolution,
          sceneRadius,
          highlightedGeometryId,
        );
        engine.geometryRoot.add(built.group);
        engine.geometryLineMaterials = built.lineMaterials;
      }
      engine.requestRender();
    }, [
      geometryFeatures,
      geometryDrawTool,
      draftGeometryVertices,
      verticalExaggeration,
      highlightedGeometryId,
      modelLayers,
    ]);

    // Expose camera presets, zoom, and focus actions to parent HUD
    useImperativeHandle(ref, () => {
      const getSceneBounds = (): { center: THREE.Vector3; radius: number } => {
        const engine = engineRef.current;
        if (!engine) return { center: new THREE.Vector3(), radius: 120 };
        _box3.makeEmpty();
        engine.modelsRoot.traverse((child) => {
          if (((child as THREE.Mesh).isMesh || (child as THREE.Points).isPoints) && child.visible) {
            _box3.expandByObject(child);
          }
        });
        engine.kmlRoot.traverse((child) => {
          if (child.visible && (child instanceof Line2 || (child as THREE.Mesh).isMesh)) {
            _box3.expandByObject(child);
          }
        });
        if (_box3.isEmpty()) {
          return { center: new THREE.Vector3(0, 0, 0), radius: 110 };
        }
        _box3.getCenter(_boxCenter);
        _box3.getSize(_boxSize);
        const radius = Math.max(20, _boxSize.length() * 0.45);
        return { center: _boxCenter.clone(), radius };
      };

      const calibrateFrustumAndFog = (radius: number) => {
        const engine = engineRef.current;
        if (!engine) return;
        const safeRadius = Math.max(15, radius);
        engine.setSceneRadius(safeRadius);
        engine.camera.near = Math.max(0.01, Math.min(8, safeRadius * 0.0005));
        engine.camera.far = Math.max(25000, safeRadius * 45);
        engine.camera.updateProjectionMatrix();
        engine.controls.minDistance = 0.0001;
        engine.controls.maxDistance = Math.max(500000, safeRadius * 50);
        if (engine.scene.fog instanceof THREE.FogExp2) {
          engine.scene.fog.density = Math.min(0.00115, 0.32 / Math.max(safeRadius * 2.5, 280));
        }
      };

      const frameBox = (center: THREE.Vector3, radius: number) => {
        const engine = engineRef.current;
        if (!engine) return;
        calibrateFrustumAndFog(radius);
        const dist = Math.max(30, radius * 1.55);
        engine.startCameraTransition(
          new THREE.Vector3(
            center.x + dist * 0.68,
            center.y + dist * 0.56,
            center.z + dist * 0.74,
          ),
          center,
        );
      };

      return {
        setCameraPreset: (preset: CameraPreset) => {
          const engine = engineRef.current;
          if (!engine) return;
          const { center, radius } = getSceneBounds();
          calibrateFrustumAndFog(radius);
          const dist = Math.max(45, radius * 1.45);

          if (preset === 'top') {
            engine.startCameraTransition(
              new THREE.Vector3(center.x, center.y + dist * 1.35, center.z + 0.01),
              center,
            );
          } else if (preset === 'north') {
            engine.startCameraTransition(
              new THREE.Vector3(center.x, center.y + dist * 0.35, center.z + dist),
              center,
            );
          } else if (preset === 'east') {
            engine.startCameraTransition(
              new THREE.Vector3(center.x - dist, center.y + dist * 0.35, center.z),
              center,
            );
          } else if (preset === 'west') {
            engine.startCameraTransition(
              new THREE.Vector3(center.x + dist, center.y + dist * 0.35, center.z),
              center,
            );
          } else {
            engine.startCameraTransition(
              new THREE.Vector3(
                center.x + dist * 0.72,
                center.y + dist * 0.56,
                center.z + dist * 0.78,
              ),
              center,
            );
          }
        },
        zoomBy: (factor: number) => {
          const engine = engineRef.current;
          if (!engine) return;
          const offset = engine.camera.position.clone().sub(engine.controls.target);
          const dist = offset.length();
          if (factor < 1 && dist <= 0.15) {
            // Infinite zoom-in fly-through for HUD '+' button as well
            const forward = engine.controls.target
              .clone()
              .sub(engine.camera.position)
              .normalize();
            const advance = Math.max(0.1, dist * (1 - factor));
            engine.startCameraTransition(
              engine.camera.position.clone().addScaledVector(forward, advance),
              engine.controls.target.clone().addScaledVector(forward, advance),
            );
            return;
          }
          const nextDist = Math.max(0.005, dist * factor);
          offset.setLength(nextDist);
          engine.camera.near = THREE.MathUtils.clamp(nextDist * 0.015, 0.001, 12);
          engine.camera.updateProjectionMatrix();
          engine.startCameraTransition(
            engine.controls.target.clone().add(offset),
            engine.controls.target.clone(),
          );
        },
        resetNorth: () => {
          const engine = engineRef.current;
          if (!engine) return;
          const offset = engine.camera.position.clone().sub(engine.controls.target);
          const dist = offset.length();
          const horiz = Math.max(10, Math.hypot(offset.x, offset.z));
          const nextPos = new THREE.Vector3(
            engine.controls.target.x,
            engine.controls.target.y + offset.y,
            engine.controls.target.z + Math.min(dist, horiz),
          );
          engine.startCameraTransition(nextPos, engine.controls.target.clone());
        },
        focusBounds: (bounds: GeoBounds, verticalOffset = 0) => {
          const engine = engineRef.current;
          if (!engine) return;
          const sw = wgs84ToLocalEnu(
            { lat: bounds.minLat, lon: bounds.minLon, alt: bounds.minAlt + verticalOffset },
            worldOriginRef.current,
          );
          const ne = wgs84ToLocalEnu(
            { lat: bounds.maxLat, lon: bounds.maxLon, alt: bounds.maxAlt + verticalOffset },
            worldOriginRef.current,
          );
          const exag = verticalExagRef.current;
          const center = new THREE.Vector3(
            (sw.x + ne.x) / 2,
            ((sw.y + ne.y) / 2) * exag,
            (sw.z + ne.z) / 2,
          );
          const radius = Math.max(
            20,
            Math.hypot(ne.x - sw.x, (ne.y - sw.y) * exag, ne.z - sw.z) * 0.6,
          );
          frameBox(center, radius);
        },
        focusModelById: (layerId: string) => {
          const obj = modelObjectsRef.current.get(layerId);
          if (!obj) return;
          obj.updateMatrixWorld(true);
          _box3.makeEmpty().setFromObject(obj);
          if (_box3.isEmpty()) return;
          _box3.getCenter(_boxCenter);
          _box3.getSize(_boxSize);
          const radius = Math.max(12, _boxSize.length() * 0.5);
          frameBox(_boxCenter.clone(), radius);
        },
        focusGeometryFeature: (feature: SceneGeometryFeature) => {
          if (feature.vertices.length === 0) return;
          const exag = Math.max(0.01, verticalExagRef.current);
          _box3.makeEmpty();
          for (const v of feature.vertices) {
            _box3.expandByPoint(new THREE.Vector3(v.local[0], v.local[1] * exag, v.local[2]));
          }
          _box3.getCenter(_boxCenter);
          _box3.getSize(_boxSize);
          const radius = Math.max(18, _boxSize.length() * 0.65);
          frameBox(_boxCenter.clone(), radius);
        },
        clearMeasurement: () => {
          engineRef.current?.clearMeasurementVisuals();
        },
        clearProfile: () => {
          engineRef.current?.clearProfileVisuals();
        },
        undoProfilePoint: () => {
          const engine = engineRef.current;
          if (!engine || engine.profileVertices.length === 0) return;
          engine.profileVertices.pop();
          engine.rebuildProfileFromVertices();
        },
        generateCenterProfile: () => {
          const engine = engineRef.current;
          if (!engine) return;
          const { center } = getSceneBounds();
          _box3.makeEmpty();
          engine.modelsRoot.traverse((child) => {
            if (((child as THREE.Mesh).isMesh || (child as THREE.Points).isPoints) && child.visible) {
              _box3.expandByObject(child);
            }
          });
          const exag = Math.max(0.01, verticalExagRef.current);
          let halfSpanX = 80;
          let baseY = center.y / exag;
          let midZ = center.z;
          let midX = center.x;
          if (!_box3.isEmpty()) {
            _box3.getCenter(_boxCenter);
            _box3.getSize(_boxSize);
            halfSpanX = Math.max(10, _boxSize.x * 0.42);
            midX = _boxCenter.x;
            midZ = _boxCenter.z;
            baseY = _boxCenter.y / exag;
          }
          engine.profileVertices.length = 0;
          engine.profileVertices.push(
            new THREE.Vector3(midX - halfSpanX, baseY, midZ),
            new THREE.Vector3(midX + halfSpanX, baseY, midZ),
          );
          engine.rebuildProfileFromVertices();
        },
        getProfileVertices: (): [number, number, number][] => {
          const engine = engineRef.current;
          if (!engine) return [];
          return engine.profileVertices.map((v) => [v.x, v.y, v.z]);
        },
        setProfileVertices: (vertices: [number, number, number][]) => {
          const engine = engineRef.current;
          if (!engine) return;
          engine.profileVertices.length = 0;
          for (const v of vertices) {
            if (Array.isArray(v) && v.length === 3) {
              engine.profileVertices.push(new THREE.Vector3(v[0], v[1], v[2]));
            }
          }
          if (engine.profileVertices.length === 0) {
            engine.clearProfileVisuals();
          } else {
            engine.rebuildProfileFromVertices();
          }
        },
        setProfileHoverSample: (sample: ProfileSamplePoint | null) => {
          const engine = engineRef.current;
          if (!engine || !engine.profileHoverMarker) return;
          if (!sample) {
            engine.profileHoverMarker.visible = false;
          } else {
            const exag = Math.max(0.01, verticalExagRef.current);
            engine.profileHoverMarker.position.set(
              sample.localX,
              sample.localY * exag + 0.35,
              sample.localZ,
            );
            engine.profileHoverMarker.visible = true;
          }
          engine.requestRender();
        },
        setCameraPose: (
          position: [number, number, number],
          target: [number, number, number],
          fov?: number,
        ) => {
          const engine = engineRef.current;
          if (!engine) return;
          const { radius } = getSceneBounds();
          calibrateFrustumAndFog(radius);
          engine.cancelCameraTransition();
          engine.camera.position.set(position[0], position[1], position[2]);
          engine.controls.target.set(target[0], target[1], target[2]);
          if (typeof fov === 'number' && Number.isFinite(fov) && fov >= 10 && fov <= 120) {
            engine.camera.fov = fov;
            engine.camera.updateProjectionMatrix();
          }
          engine.controls.update();
          engine.requestRender();
        },
        captureCurrentCamera: (): CapturedCameraState | null => {
          const engine = engineRef.current;
          if (!engine) return null;
          let thumbnail: string | undefined;
          const prevPathVis = engine.cameraPathRoot.visible;
          try {
            engine.cameraPathRoot.visible = false;
            engine.renderer.render(engine.scene, engine.camera);
            const thumbCanvas = document.createElement('canvas');
            thumbCanvas.width = 160;
            thumbCanvas.height = 90;
            const ctx = thumbCanvas.getContext('2d');
            if (ctx) {
              const src = engine.renderer.domElement;
              const srcAspect = src.width / Math.max(1, src.height);
              const dstAspect = 160 / 90;
              let sx = 0;
              let sy = 0;
              let sw = src.width;
              let sh = src.height;
              if (srcAspect > dstAspect) {
                sw = src.height * dstAspect;
                sx = (src.width - sw) / 2;
              } else {
                sh = src.width / dstAspect;
                sy = (src.height - sh) / 2;
              }
              ctx.drawImage(src, sx, sy, sw, sh, 0, 0, 160, 90);
              thumbnail = thumbCanvas.toDataURL('image/jpeg', 0.72);
            }
          } catch {
            // Thumbnail capture is optional
          } finally {
            engine.cameraPathRoot.visible = prevPathVis;
            engine.requestRender();
          }

          return {
            position: [engine.camera.position.x, engine.camera.position.y, engine.camera.position.z],
            target: [engine.controls.target.x, engine.controls.target.y, engine.controls.target.z],
            fov: engine.camera.fov,
            thumbnail,
          };
        },
        generateOrbitKeyframes: (): Omit<CameraKeyframe, 'id'>[] => {
          const engine = engineRef.current;
          if (!engine) return [];
          const { center, radius } = getSceneBounds();
          const dist = Math.max(35, radius * 1.48);
          const elev = Math.max(18, radius * 0.52);
          const stops = [
            { label: 'SE Approach', angle: Math.PI * 0.25, elevScale: 1.0 },
            { label: 'SW Low Pass', angle: Math.PI * 0.75, elevScale: 0.65 },
            { label: 'NW Ridge View', angle: Math.PI * 1.25, elevScale: 1.15 },
            { label: 'NE Overview', angle: Math.PI * 1.75, elevScale: 0.9 },
          ];
          return stops.map((s) => ({
            label: s.label,
            position: [
              center.x + Math.cos(s.angle) * dist,
              center.y + elev * s.elevScale,
              center.z + Math.sin(s.angle) * dist,
            ],
            target: [center.x, center.y, center.z],
            fov: engine.camera.fov,
            durationToNext: 3.5,
          }));
        },
        jumpToKeyframe: (keyframe: CameraKeyframe, instant = false) => {
          const engine = engineRef.current;
          if (!engine) return;
          const pos = new THREE.Vector3(...keyframe.position);
          const tgt = new THREE.Vector3(...keyframe.target);
          if (Math.abs(engine.camera.fov - keyframe.fov) > 0.1) {
            engine.camera.fov = keyframe.fov;
            engine.camera.updateProjectionMatrix();
          }
          if (keyframe.layerOpacities) {
            for (const meta of modelLayersRef.current) {
              const op = keyframe.layerOpacities[meta.id];
              if (typeof op === 'number') {
                const obj = modelObjectsRef.current.get(meta.id);
                if (obj) applyModelLayerVisuals(obj, meta.visible, op);
              }
            }
          }
          if (instant) {
            engine.cancelCameraTransition();
            engine.camera.position.copy(pos);
            engine.controls.target.copy(tgt);
            engine.controls.update();
            engine.requestRender();
          } else {
            engine.startCameraTransition(pos, tgt);
            engine.requestRender();
          }
        },
        applyLayerOpacities: (layerOpacities: Record<string, number>) => {
          const engine = engineRef.current;
          if (!engine) return;
          for (const meta of modelLayersRef.current) {
            const op = layerOpacities[meta.id];
            if (typeof op === 'number') {
              const obj = modelObjectsRef.current.get(meta.id);
              if (obj) applyModelLayerVisuals(obj, meta.visible, op);
            }
          }
          engine.requestRender();
        },
        applyCameraPathTime: (
          keyframes: CameraKeyframe[],
          timeSec: number,
          interpolation: CameraInterpolationMode,
          loop: boolean,
        ) => {
          const engine = engineRef.current;
          if (!engine) return;
          const pose = evaluateCameraPath(keyframes, timeSec, interpolation, loop);
          if (!pose) return;
          engine.cancelCameraTransition();
          engine.camera.position.copy(pose.position);
          engine.controls.target.copy(pose.target);
          if (Math.abs(engine.camera.fov - pose.fov) > 0.05) {
            engine.camera.fov = pose.fov;
            engine.camera.updateProjectionMatrix();
          }
          for (const meta of modelLayersRef.current) {
            const op = pose.layerOpacities[meta.id];
            if (typeof op === 'number') {
              const obj = modelObjectsRef.current.get(meta.id);
              if (obj) applyModelLayerVisuals(obj, meta.visible, op);
            }
          }
          engine.controls.update();
          engine.requestRender();
        },
        exportKeyframedVideo: async (
          keyframes: CameraKeyframe[],
          options: VideoExportOptions,
          onProgress: (progress: VideoExportProgress) => void,
          signal: AbortSignal,
        ): Promise<ExportedVideoResult> => {
          const engine = engineRef.current;
          if (!engine) {
            throw new Error('3D viewport is not initialized.');
          }
          if (keyframes.length < 2) {
            throw new Error('Add at least 2 camera keyframes to export a video.');
          }
          if (typeof MediaRecorder === 'undefined') {
            throw new Error('Video recording (MediaRecorder) is not supported in this browser.');
          }

          const totalDuration = getCameraPathDuration(keyframes, options.loop);
          const fps = Math.max(15, Math.min(60, Math.round(options.fps)));
          const totalFrames = Math.max(2, Math.round(totalDuration * fps));

          // Resolve export dimensions (0 means current viewport size, rounded to even numbers for H.264/VP9)
          const origW = Math.max(2, engine.resolution.x);
          const origH = Math.max(2, engine.resolution.y);
          const targetW = Math.max(2, Math.floor((options.width > 0 ? options.width : origW) / 2) * 2);
          const targetH = Math.max(2, Math.floor((options.height > 0 ? options.height : origH) / 2) * 2);

          // Select highest-compatibility video codec (MP4 H.264 preferred on Chromium/Windows, fallback WebM VP9/VP8)
          const candidateCodecs: { mime: string; ext: 'mp4' | 'webm' }[] = [
            { mime: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
            { mime: 'video/mp4;codecs=avc1.4d002a', ext: 'mp4' },
            { mime: 'video/mp4', ext: 'mp4' },
            { mime: 'video/webm;codecs=vp9', ext: 'webm' },
            { mime: 'video/webm;codecs=vp8', ext: 'webm' },
            { mime: 'video/webm', ext: 'webm' },
          ];
          const chosen =
            candidateCodecs.find((c) => MediaRecorder.isTypeSupported(c.mime)) ??
            { mime: '', ext: 'webm' as const };

          // Snapshot original viewport & camera state for guaranteed restoration
          const savedPos = engine.camera.position.clone();
          const savedTarget = engine.controls.target.clone();
          const savedFov = engine.camera.fov;
          const savedAspect = engine.camera.aspect;
          const savedPixelRatio = engine.renderer.getPixelRatio();
          const savedControlsEnabled = engine.controls.enabled;
          const savedPathVisible = engine.cameraPathRoot.visible;

          // Offscreen 2D canvas receives blitted WebGL frames cleanly at exact target resolution
          const captureCanvas = document.createElement('canvas');
          captureCanvas.width = targetW;
          captureCanvas.height = targetH;
          const captureCtx = captureCanvas.getContext('2d');
          if (!captureCtx) {
            throw new Error('Unable to initialize 2D capture canvas for video export.');
          }

          const stream = captureCanvas.captureStream(fps);
          const bitsPerSecond = targetW >= 1900 ? 12_000_000 : 8_000_000;
          const recorderOptions: MediaRecorderOptions = { videoBitsPerSecond: bitsPerSecond };
          if (chosen.mime) {
            recorderOptions.mimeType = chosen.mime;
          }
          const recorder = new MediaRecorder(stream, recorderOptions);
          const chunks: BlobPart[] = [];
          recorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) chunks.push(ev.data);
          };

          const stoppedPromise = new Promise<Blob>((resolve, reject) => {
            recorder.onstop = () => {
              const outType = chosen.mime || recorder.mimeType || 'video/webm';
              resolve(new Blob(chunks, { type: outType }));
            };
            recorder.onerror = () => reject(new Error('Video encoder encountered an error.'));
          });

          try {
            engine.cancelCameraTransition();
            engine.controls.enabled = false;
            if (options.hidePathPreview) {
              engine.cameraPathRoot.visible = false;
            }

            // Resize WebGL drawing buffer without altering CSS display layout
            engine.renderer.setPixelRatio(1);
            engine.renderer.setSize(targetW, targetH, false);
            engine.camera.aspect = targetW / targetH;
            engine.camera.updateProjectionMatrix();
            for (const mat of engine.lineMaterials) {
              mat.resolution.set(targetW, targetH);
            }
            for (const mat of engine.pathLineMaterials) {
              mat.resolution.set(targetW, targetH);
            }

            onProgress({
              active: true,
              currentFrame: 0,
              totalFrames,
              percent: 0,
              statusText: `Recording ${targetW}×${targetH} @ ${fps} fps...`,
            });

            recorder.start(250);
            const frameIntervalMs = 1000 / fps;
            const exportStartMs = performance.now();

            for (let frame = 0; frame < totalFrames; frame++) {
              if (signal.aborted) {
                throw new DOMException('Video export cancelled.', 'AbortError');
              }

              const timeSec =
                options.loop
                  ? (frame / totalFrames) * totalDuration
                  : (frame / Math.max(1, totalFrames - 1)) * totalDuration;

              const pose = evaluateCameraPath(
                keyframes,
                timeSec,
                options.interpolation,
                options.loop,
              );
              if (pose) {
                engine.camera.position.copy(pose.position);
                engine.camera.fov = pose.fov;
                engine.camera.updateProjectionMatrix();
                engine.camera.lookAt(pose.target);
                engine.controls.target.copy(pose.target);
                for (const meta of modelLayersRef.current) {
                  const op = pose.layerOpacities[meta.id];
                  if (typeof op === 'number') {
                    const obj = modelObjectsRef.current.get(meta.id);
                    if (obj) applyModelLayerVisuals(obj, meta.visible, op);
                  }
                }
              }

              updateZoomScaledLabels(engine.geometryRoot, engine.camera, targetH);
              updateZoomScaledLabels(engine.profileAnnotationsRoot, engine.camera, targetH);
              engine.renderer.render(engine.scene, engine.camera);
              captureCtx.drawImage(engine.renderer.domElement, 0, 0, targetW, targetH);

              if (frame % 3 === 0 || frame === totalFrames - 1) {
                const pct = Math.min(99, Math.round(((frame + 1) / totalFrames) * 100));
                onProgress({
                  active: true,
                  currentFrame: frame + 1,
                  totalFrames,
                  percent: pct,
                  statusText: `Recording frame ${frame + 1} / ${totalFrames} (${targetW}×${targetH})`,
                });
              }

              // Pace frames accurately to real-time playback speed while keeping UI responsive
              const nextFrameTargetMs = exportStartMs + (frame + 1) * frameIntervalMs;
              const delayMs = Math.max(4, nextFrameTargetMs - performance.now());
              await new Promise<void>((resolve) => window.setTimeout(resolve, delayMs));
            }

            onProgress({
              active: true,
              currentFrame: totalFrames,
              totalFrames,
              percent: 100,
              statusText: 'Finalizing video file...',
            });

            if (recorder.state !== 'inactive') {
              recorder.stop();
            }
            const blob = await stoppedPromise;
            const actualMime = chosen.mime || recorder.mimeType || 'video/webm';
            const extension: 'mp4' | 'webm' = actualMime.includes('mp4') ? 'mp4' : 'webm';
            return { blob, extension, mimeType: actualMime };
          } finally {
            if (recorder.state !== 'inactive') {
              try {
                recorder.stop();
              } catch {
                // Ignore stop race on abort
              }
            }
            for (const track of stream.getTracks()) {
              track.stop();
            }

            // Restore exact viewport, layer opacity, & camera state
            for (const meta of modelLayersRef.current) {
              const obj = modelObjectsRef.current.get(meta.id);
              if (obj) applyModelLayerVisuals(obj, meta.visible, meta.opacity);
            }
            engine.renderer.setPixelRatio(savedPixelRatio);
            engine.renderer.setSize(origW, origH, false);
            engine.camera.aspect = savedAspect;
            engine.camera.fov = savedFov;
            engine.camera.position.copy(savedPos);
            engine.controls.target.copy(savedTarget);
            engine.camera.updateProjectionMatrix();
            for (const mat of engine.lineMaterials) {
              mat.resolution.set(origW, origH);
            }
            for (const mat of engine.pathLineMaterials) {
              mat.resolution.set(origW, origH);
            }
            for (const mat of engine.geometryLineMaterials) {
              mat.resolution.set(origW, origH);
            }
            engine.cameraPathRoot.visible = savedPathVisible;
            engine.controls.enabled = savedControlsEnabled;
            engine.controls.update();
            engine.requestRender();
          }
        },
      };
    }, []);

    return (
      <div className="relative w-full h-full select-none">
        <div
          ref={mountRef}
          className={`w-full h-full ${
            measureMode || profileDrawMode || profilePointMode || geometryDrawTool !== 'none'
              ? 'cursor-crosshair'
              : 'cursor-grab active:cursor-grabbing'
          }`}
        />
        {contextLost && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#0d1117]/95 z-20">
            <div className="max-w-sm text-center px-6 py-5 rounded-xl bg-[#161b22] border border-slate-700/80">
              <h2 className="text-base font-semibold text-slate-100 mb-1.5">
                WebGL Context Paused
              </h2>
              <p className="text-sm text-slate-400">
                Graphics context was interrupted. Waiting for hardware recovery or resize the window to restore rendering.
              </p>
            </div>
          </div>
        )}
      </div>
    );
  },
);
