import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import type { CameraInterpolationMode, CameraKeyframe } from '../types/geospatial';

export interface EvaluatedCameraPose {
  position: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
  layerOpacities: Record<string, number>;
}

export interface CameraPathVisualResult {
  group: THREE.Group;
  lineMaterials: LineMaterial[];
}

/**
 * Linearly interpolate per-layer opacities between two keyframes, clamped to [0, 1].
 */
function interpolateLayerOpacities(
  opA: Record<string, number> | undefined,
  opB: Record<string, number> | undefined,
  u: number,
): Record<string, number> {
  const result: Record<string, number> = {};
  const ids = new Set<string>();
  if (opA) {
    for (const id of Object.keys(opA)) ids.add(id);
  }
  if (opB) {
    for (const id of Object.keys(opB)) ids.add(id);
  }
  for (const id of ids) {
    const a = opA && typeof opA[id] === 'number' ? opA[id] : 1;
    const b = opB && typeof opB[id] === 'number' ? opB[id] : 1;
    result[id] = Math.max(0, Math.min(1, THREE.MathUtils.lerp(a, b, u)));
  }
  return result;
}

/**
 * Calculate total animation duration in seconds for a keyframe sequence.
 */
export function getCameraPathDuration(keyframes: CameraKeyframe[], loop: boolean): number {
  if (keyframes.length < 2) return 0;
  const segmentCount = loop ? keyframes.length : keyframes.length - 1;
  let total = 0;
  for (let i = 0; i < segmentCount; i++) {
    total += Math.max(0.05, keyframes[i].durationToNext || 3);
  }
  return total;
}

/**
 * Smoothstep easing function: zero derivative at 0 and 1.
 */
function smoothstep01(u: number): number {
  const t = Math.max(0, Math.min(1, u));
  return t * t * (3 - 2 * t);
}

/**
 * Evaluate interpolated camera position, look-at target, FOV, and per-layer opacities at a given time (seconds).
 *
 * - In 'smooth' mode: uses centripetal Catmull-Rom splines through all keyframe positions and targets,
 *   passing through each keyframe at its exact scheduled timestamp with gentle global ease-in/out on open paths.
 * - In 'linear' mode: uses per-segment smoothstepped linear interpolation so the camera eases cleanly
 *   into and out of each stop.
 */
export function evaluateCameraPath(
  keyframes: CameraKeyframe[],
  timeSec: number,
  interpolation: CameraInterpolationMode,
  loop: boolean,
): EvaluatedCameraPose | null {
  if (keyframes.length === 0) return null;
  if (keyframes.length === 1) {
    const k = keyframes[0];
    return {
      position: new THREE.Vector3(...k.position),
      target: new THREE.Vector3(...k.target),
      fov: k.fov || 46,
      layerOpacities: { ...(k.layerOpacities ?? {}) },
    };
  }

  const segmentCount = loop ? keyframes.length : keyframes.length - 1;
  const durations: number[] = [];
  let totalDuration = 0;
  for (let i = 0; i < segmentCount; i++) {
    const d = Math.max(0.05, keyframes[i].durationToNext || 3);
    durations.push(d);
    totalDuration += d;
  }

  if (totalDuration <= 0) {
    const k = keyframes[0];
    return {
      position: new THREE.Vector3(...k.position),
      target: new THREE.Vector3(...k.target),
      fov: k.fov || 46,
      layerOpacities: { ...(k.layerOpacities ?? {}) },
    };
  }

  let t = timeSec;
  if (loop) {
    t = ((t % totalDuration) + totalDuration) % totalDuration;
  } else {
    t = Math.max(0, Math.min(totalDuration, t));
  }

  // Find active segment and local fraction [0, 1]
  let segIndex = segmentCount - 1;
  let segU = 1;
  let acc = 0;
  for (let i = 0; i < segmentCount; i++) {
    const d = durations[i];
    if (t <= acc + d || i === segmentCount - 1) {
      segIndex = i;
      segU = d > 0 ? Math.max(0, Math.min(1, (t - acc) / d)) : 1;
      break;
    }
    acc += d;
  }

  const nextIndex = (segIndex + 1) % keyframes.length;
  const kA = keyframes[segIndex];
  const kB = keyframes[nextIndex];

  if (interpolation === 'linear' || keyframes.length === 2) {
    const easedU = loop ? segU : smoothstep01(segU);
    const position = new THREE.Vector3(...kA.position).lerp(
      new THREE.Vector3(...kB.position),
      easedU,
    );
    const target = new THREE.Vector3(...kA.target).lerp(
      new THREE.Vector3(...kB.target),
      easedU,
    );
    const fov = THREE.MathUtils.lerp(kA.fov || 46, kB.fov || 46, easedU);
    const layerOpacities = interpolateLayerOpacities(kA.layerOpacities, kB.layerOpacities, easedU);
    return { position, target, fov, layerOpacities };
  }

  // Smooth centripetal Catmull-Rom spline for 3+ keyframes
  const posPts = keyframes.map((k) => new THREE.Vector3(...k.position));
  const tgtPts = keyframes.map((k) => new THREE.Vector3(...k.target));

  const posCurve = new THREE.CatmullRomCurve3(posPts, loop, 'centripetal', 0.5);
  const tgtCurve = new THREE.CatmullRomCurve3(tgtPts, loop, 'centripetal', 0.5);

  // Subtle acceleration at the very start & deceleration at the very end for open paths
  let localU = segU;
  if (!loop) {
    if (segIndex === 0 && segmentCount > 1) {
      // Ease-in on first segment (smooth start, constant velocity out)
      localU = segU * segU * (2 - segU) * 0.5 + segU * 0.5;
    } else if (segIndex === segmentCount - 1 && segmentCount > 1) {
      // Ease-out on last segment
      const inv = 1 - segU;
      const easedOut = 1 - inv * inv;
      localU = easedOut * 0.5 + segU * 0.5;
    }
  }

  const globalU = Math.max(0, Math.min(1, (segIndex + localU) / segmentCount));
  const position = posCurve.getPoint(globalU);
  const target = tgtCurve.getPoint(globalU);
  const fov = THREE.MathUtils.lerp(kA.fov || 46, kB.fov || 46, localU);
  const layerOpacities = interpolateLayerOpacities(kA.layerOpacities, kB.layerOpacities, localU);

  return { position, target, fov, layerOpacities };
}

/**
 * Build a clean 3D visualization of the planned camera flight path & keyframe camera nodes.
 */
export function buildCameraPathVisual(
  keyframes: CameraKeyframe[],
  interpolation: CameraInterpolationMode,
  loop: boolean,
  resolution: THREE.Vector2,
): CameraPathVisualResult {
  const group = new THREE.Group();
  group.name = 'camera-path-preview';
  const lineMaterials: LineMaterial[] = [];

  if (keyframes.length === 0) {
    return { group, lineMaterials };
  }

  // Estimate scene scale from keyframe spread so camera markers stay proportionate
  const box = new THREE.Box3();
  for (const kf of keyframes) {
    box.expandByPoint(new THREE.Vector3(...kf.position));
    box.expandByPoint(new THREE.Vector3(...kf.target));
  }
  const size = box.getSize(new THREE.Vector3());
  const markerScale = Math.max(1.2, Math.min(28, size.length() * 0.018));

  // Camera keyframe markers (cone pointing toward target + subtle sightline)
  const coneGeom = new THREE.ConeGeometry(markerScale * 0.55, markerScale * 1.4, 4);
  coneGeom.rotateX(Math.PI / 2); // Tip points toward +Z, align with lookAt

  const sightMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.35,
  });

  keyframes.forEach((kf, idx) => {
    const pos = new THREE.Vector3(...kf.position);
    const tgt = new THREE.Vector3(...kf.target);

    const coneMat = new THREE.MeshStandardMaterial({
      color: idx === 0 ? 0x34d399 : idx === keyframes.length - 1 ? 0xf59e0b : 0x38bdf8,
      emissive: idx === 0 ? 0x065f46 : idx === keyframes.length - 1 ? 0x78350f : 0x0c4a6e,
      emissiveIntensity: 0.6,
      roughness: 0.35,
      metalness: 0.2,
    });

    const marker = new THREE.Mesh(coneGeom.clone(), coneMat);
    marker.position.copy(pos);
    marker.lookAt(tgt);
    marker.renderOrder = 15;
    group.add(marker);

    // Subtle sightline from camera position halfway toward target
    const sightEnd = pos.clone().lerp(tgt, 0.28);
    const sightGeom = new THREE.BufferGeometry().setFromPoints([pos, sightEnd]);
    const sightLine = new THREE.Line(sightGeom, sightMat.clone());
    sightLine.renderOrder = 14;
    group.add(sightLine);
  });
  coneGeom.dispose();
  sightMat.dispose();

  // Flight path spline curve
  if (keyframes.length >= 2) {
    const totalDur = getCameraPathDuration(keyframes, loop);
    const samples = Math.max(48, keyframes.length * 28);
    const flatPositions: number[] = [];

    for (let i = 0; i <= samples; i++) {
      const t = (i / samples) * totalDur;
      const pose = evaluateCameraPath(keyframes, t, interpolation, loop);
      if (pose) {
        flatPositions.push(pose.position.x, pose.position.y, pose.position.z);
      }
    }

    if (flatPositions.length >= 6) {
      const lineGeom = new LineGeometry();
      lineGeom.setPositions(flatPositions);
      const lineMat = new LineMaterial({
        color: 0x38bdf8,
        linewidth: 2.5,
        transparent: true,
        opacity: 0.88,
        resolution: resolution.clone(),
      });
      const pathLine = new Line2(lineGeom, lineMat);
      pathLine.computeLineDistances();
      pathLine.renderOrder = 14;
      group.add(pathLine);
      lineMaterials.push(lineMat);
    }
  }

  return { group, lineMaterials };
}
