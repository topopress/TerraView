import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import type {
  ElevationProfileData,
  GeoPoint,
  ProfileSamplePoint,
  ProfileVertexMarker,
} from '../types/geospatial';
import { localEnuToWgs84 } from '../geospatial/geoMath';

const _raycaster = new THREE.Raycaster();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3(0, -1, 0);
const _bounds = new THREE.Box3();

export interface Profile3DVisualResult {
  group: THREE.Group;
  lineMaterials: LineMaterial[];
  hoverMarker: THREE.Mesh;
}

function collectVisibleMeshes(root: THREE.Object3D): THREE.Object3D[] {
  const targets: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if (((obj as THREE.Mesh).isMesh || (obj as THREE.Points).isPoints) && obj.visible) {
      // Ensure all ancestor groups are also visible
      let cur: THREE.Object3D | null = obj;
      let visible = true;
      while (cur) {
        if (!cur.visible) {
          visible = false;
          break;
        }
        cur = cur.parent;
      }
      if (visible) {
        targets.push(obj);
      }
    }
  });
  return targets;
}

/**
 * Sample an accurate 3D elevation profile across visible 3D model meshes or point clouds along a 2+ vertex polyline.
 * All input vertices are in unexaggerated local ENU meters (x = East, y = Up, z = South).
 */
export function sampleElevationProfile(
  verticesLocal: THREE.Vector3[],
  modelsRoot: THREE.Object3D,
  worldOrigin: GeoPoint,
  verticalExaggeration: number,
  sampleCount: number,
  title: string,
  crsName: string,
): ElevationProfileData | null {
  if (verticesLocal.length < 2) return null;

  const exag = Math.max(0.01, verticalExaggeration);
  const visibleMeshes = collectVisibleMeshes(modelsRoot);
  _raycaster.params.Points.threshold = 1.5;

  // Compute scene vertical ceiling for downward raycasting
  _bounds.makeEmpty();
  for (const m of visibleMeshes) {
    _bounds.expandByObject(m);
  }
  const rayTopY = _bounds.isEmpty() ? 5000 : _bounds.max.y + 5000;

  // Compute cumulative horizontal segment lengths
  const segLengths: number[] = [];
  let totalHoriz = 0;
  for (let i = 0; i < verticesLocal.length - 1; i++) {
    const a = verticesLocal[i];
    const b = verticesLocal[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    segLengths.push(len);
    totalHoriz += len;
  }

  if (totalHoriz < 0.01) return null;

  const sampleAtXZ = (x: number, z: number, fallbackY: number): { localY: number; hasHit: boolean } => {
    if (visibleMeshes.length === 0) {
      return { localY: fallbackY, hasHit: false };
    }
    _rayOrigin.set(x, rayTopY, z);
    _raycaster.set(_rayOrigin, _rayDir);
    const hits = _raycaster.intersectObjects(visibleMeshes, false);
    if (hits.length > 0) {
      // Top-most hit (closest to rayTopY) represents the upper 3D surface (DSM)
      const topY = hits[0].point.y / exag;
      if (Number.isFinite(topY)) {
        return { localY: topY, hasHit: true };
      }
    }
    return { localY: fallbackY, hasHit: false };
  };

  // Sample evenly spaced stations along the total horizontal path
  const count = Math.max(24, Math.min(600, Math.round(sampleCount)));
  const rawSamples: {
    distance: number;
    localX: number;
    localY: number;
    localZ: number;
    hasHit: boolean;
  }[] = [];

  for (let s = 0; s <= count; s++) {
    const dist = (s / count) * totalHoriz;
    let acc = 0;
    let segIdx = segLengths.length - 1;
    let segU = 1;
    for (let i = 0; i < segLengths.length; i++) {
      const len = segLengths[i];
      if (dist <= acc + len || i === segLengths.length - 1) {
        segIdx = i;
        segU = len > 0 ? Math.max(0, Math.min(1, (dist - acc) / len)) : 0;
        break;
      }
      acc += len;
    }

    const vA = verticesLocal[segIdx];
    const vB = verticesLocal[segIdx + 1];
    const x = THREE.MathUtils.lerp(vA.x, vB.x, segU);
    const z = THREE.MathUtils.lerp(vA.z, vB.z, segU);
    const fallbackY = THREE.MathUtils.lerp(vA.y, vB.y, segU);
    const hit = sampleAtXZ(x, z, fallbackY);

    rawSamples.push({
      distance: dist,
      localX: x,
      localY: hit.localY,
      localZ: z,
      hasHit: hit.hasHit,
    });
  }

  // Smoothly bridge any mesh hole misses between valid surface hits so charts don't spike to fallback
  let lastValidIdx = -1;
  for (let i = 0; i < rawSamples.length; i++) {
    if (rawSamples[i].hasHit) {
      if (lastValidIdx >= 0 && i - lastValidIdx > 1) {
        const y0 = rawSamples[lastValidIdx].localY;
        const y1 = rawSamples[i].localY;
        const span = i - lastValidIdx;
        for (let k = lastValidIdx + 1; k < i; k++) {
          rawSamples[k].localY = THREE.MathUtils.lerp(y0, y1, (k - lastValidIdx) / span);
        }
      }
      lastValidIdx = i;
    }
  }

  // Build final georeferenced samples & compute engineering metrics
  const samples: ProfileSamplePoint[] = [];
  let surfaceDistance = 0;
  let minElevation = Infinity;
  let maxElevation = -Infinity;
  let sumElevation = 0;
  let elevationGain = 0;
  let elevationLoss = 0;
  let maxSlopePercent = 0;
  let weightedSlopeSum = 0;

  for (let i = 0; i < rawSamples.length; i++) {
    const cur = rawSamples[i];
    const geo = localEnuToWgs84({ x: cur.localX, y: cur.localY, z: cur.localZ }, worldOrigin);
    let slopePercent = 0;

    if (i > 0) {
      const prev = samples[i - 1];
      const dh = cur.distance - prev.distance;
      const dz = geo.alt - prev.elevation;
      surfaceDistance += Math.hypot(dh, dz);
      if (dz > 0) elevationGain += dz;
      else elevationLoss += Math.abs(dz);
      if (dh > 1e-4) {
        slopePercent = (dz / dh) * 100;
        const absSlope = Math.abs(slopePercent);
        if (absSlope > maxSlopePercent) maxSlopePercent = absSlope;
        weightedSlopeSum += absSlope * dh;
      }
    }

    if (geo.alt < minElevation) minElevation = geo.alt;
    if (geo.alt > maxElevation) maxElevation = geo.alt;
    sumElevation += geo.alt;

    samples.push({
      distance: cur.distance,
      surfaceDistance,
      elevation: geo.alt,
      localX: cur.localX,
      localY: cur.localY,
      localZ: cur.localZ,
      geo,
      slopePercent,
      hasHit: cur.hasHit,
    });
  }

  // Build labeled vertex markers (A, B, C...)
  const vertices: ProfileVertexMarker[] = [];
  let accDist = 0;
  for (let i = 0; i < verticesLocal.length; i++) {
    if (i > 0) accDist += segLengths[i - 1];
    const v = verticesLocal[i];
    const hit = sampleAtXZ(v.x, v.z, v.y);
    const geo = localEnuToWgs84({ x: v.x, y: hit.localY, z: v.z }, worldOrigin);
    const label = i < 26 ? String.fromCharCode(65 + i) : `P${i + 1}`;
    vertices.push({
      label,
      distance: accDist,
      elevation: geo.alt,
      local: [v.x, hit.localY, v.z],
      geo,
    });
  }

  const firstElev = samples[0]?.elevation ?? 0;
  const lastElev = samples[samples.length - 1]?.elevation ?? 0;

  return {
    id: `profile-${Date.now()}`,
    title,
    samples,
    vertices,
    horizontalLength: totalHoriz,
    surfaceLength: surfaceDistance,
    minElevation,
    maxElevation,
    meanElevation: sumElevation / Math.max(1, samples.length),
    netElevationChange: lastElev - firstElev,
    elevationGain,
    elevationLoss,
    maxSlopePercent,
    avgSlopePercent: totalHoriz > 0 ? weightedSlopeSum / totalHoriz : 0,
    crsName,
  };
}

/**
 * Build 3D visual overlay for an active profile transect directly on top of the 3D scene.
 */
export function buildProfile3DVisual(
  profile: ElevationProfileData,
  verticalExaggeration: number,
  resolution: THREE.Vector2,
): Profile3DVisualResult {
  const group = new THREE.Group();
  group.name = 'elevation-profile-3d';
  const lineMaterials: LineMaterial[] = [];

  const exag = Math.max(0.01, verticalExaggeration);
  const lift = Math.max(0.12, Math.min(1.5, profile.horizontalLength * 0.0025));

  // 1. Bold Emerald/Cyan draped 3D surface polyline
  const flatPositions: number[] = [];
  let minLocalY = Infinity;
  for (const s of profile.samples) {
    const y = s.localY * exag;
    if (y < minLocalY) minLocalY = y;
    flatPositions.push(s.localX, y + lift, s.localZ);
  }

  if (flatPositions.length >= 6) {
    const lineGeom = new LineGeometry();
    lineGeom.setPositions(flatPositions);
    const lineMat = new LineMaterial({
      color: 0x2dd4bf,
      linewidth: 3.5,
      depthTest: true,
      resolution: resolution.clone(),
    });
    const line = new Line2(lineGeom, lineMat);
    line.renderOrder = 17;
    group.add(line);
    lineMaterials.push(lineMat);
  }

  // 2. Subtle translucent vertical curtain below the profile transect
  if (profile.samples.length >= 2 && Number.isFinite(minLocalY)) {
    const baseY = minLocalY - Math.max(1.5, (profile.maxElevation - profile.minElevation) * 0.12 * exag);
    const curtainPositions: number[] = [];
    for (let i = 0; i < profile.samples.length - 1; i++) {
      const a = profile.samples[i];
      const b = profile.samples[i + 1];
      const ay = a.localY * exag + lift * 0.5;
      const by = b.localY * exag + lift * 0.5;

      curtainPositions.push(
        a.localX, ay, a.localZ,
        a.localX, baseY, a.localZ,
        b.localX, by, b.localZ,

        b.localX, by, b.localZ,
        a.localX, baseY, a.localZ,
        b.localX, baseY, b.localZ,
      );
    }

    const curtainGeom = new THREE.BufferGeometry();
    curtainGeom.setAttribute('position', new THREE.Float32BufferAttribute(curtainPositions, 3));
    const curtainMat = new THREE.MeshBasicMaterial({
      color: 0x14b8a6,
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const curtainMesh = new THREE.Mesh(curtainGeom, curtainMat);
    curtainMesh.renderOrder = 15;
    group.add(curtainMesh);
  }

  // 3. Vertex markers (Start A = emerald, End = amber, intermediates = cyan)
  const markerRadius = Math.max(0.45, Math.min(4.5, profile.horizontalLength * 0.008));
  profile.vertices.forEach((v, idx) => {
    const color =
      idx === 0 ? 0x34d399 : idx === profile.vertices.length - 1 ? 0xf59e0b : 0x38bdf8;
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(markerRadius, 16, 16),
      new THREE.MeshBasicMaterial({ color, depthTest: false }),
    );
    sphere.position.set(v.local[0], v.local[1] * exag + lift, v.local[2]);
    sphere.renderOrder = 21;
    group.add(sphere);
  });

  // 4. Dynamic 3D hover marker synced with the 2D profile chart
  const hoverMarker = new THREE.Mesh(
    new THREE.SphereGeometry(markerRadius * 1.25, 18, 18),
    new THREE.MeshBasicMaterial({ color: 0xfef08a, depthTest: false }),
  );
  hoverMarker.visible = false;
  hoverMarker.renderOrder = 22;
  group.add(hoverMarker);

  return { group, lineMaterials, hoverMarker };
}

/**
 * Find the closest sampled station along an active elevation profile to a 3D world-local (X, Z) click.
 */
export function findNearestProfileSample(
  samples: ProfileSamplePoint[],
  localX: number,
  localZ: number,
): ProfileSamplePoint | null {
  if (samples.length === 0) return null;
  let best = samples[0];
  let bestDistSq = Infinity;
  for (const s of samples) {
    const dx = s.localX - localX;
    const dz = s.localZ - localZ;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = s;
    }
  }
  return best;
}

/**
 * Interpolate a profile sample at a specific horizontal station distance (meters).
 */
export function sampleProfileAtDistance(
  samples: ProfileSamplePoint[],
  distanceMeters: number,
): ProfileSamplePoint | null {
  if (samples.length === 0) return null;
  if (distanceMeters <= samples[0].distance) return samples[0];
  const last = samples[samples.length - 1];
  if (distanceMeters >= last.distance) return last;

  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    if (distanceMeters >= a.distance && distanceMeters <= b.distance) {
      const span = b.distance - a.distance;
      const u = span > 1e-6 ? (distanceMeters - a.distance) / span : 0;
      return {
        distance: distanceMeters,
        surfaceDistance: THREE.MathUtils.lerp(a.surfaceDistance, b.surfaceDistance, u),
        elevation: THREE.MathUtils.lerp(a.elevation, b.elevation, u),
        localX: THREE.MathUtils.lerp(a.localX, b.localX, u),
        localY: THREE.MathUtils.lerp(a.localY, b.localY, u),
        localZ: THREE.MathUtils.lerp(a.localZ, b.localZ, u),
        geo: {
          lat: THREE.MathUtils.lerp(a.geo.lat, b.geo.lat, u),
          lon: THREE.MathUtils.lerp(a.geo.lon, b.geo.lon, u),
          alt: THREE.MathUtils.lerp(a.geo.alt, b.geo.alt, u),
        },
        slopePercent: THREE.MathUtils.lerp(a.slopePercent, b.slopePercent, u),
        hasHit: a.hasHit || b.hasHit,
      };
    }
  }
  return last;
}

function createLabelSprite(text: string, isHighlighted: boolean): THREE.Sprite {
  const displayText = text.trim() || 'Point';
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const fontSize = 28;
  const font = `700 ${fontSize}px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif`;

  let textW = 120;
  if (ctx) {
    ctx.font = font;
    textW = Math.ceil(ctx.measureText(displayText).width);
  }

  const padX = 18;
  const padY = 10;
  const w = Math.min(512, Math.max(88, textW + padX * 2));
  const h = fontSize + padY * 2;
  canvas.width = w;
  canvas.height = h;

  if (ctx) {
    const r = 10;
    ctx.fillStyle = isHighlighted ? 'rgba(244, 63, 94, 0.96)' : 'rgba(15, 23, 42, 0.92)';
    ctx.beginPath();
    ctx.roundRect(2, 2, w - 4, h - 4, r);
    ctx.fill();

    ctx.strokeStyle = isHighlighted ? '#fef08a' : '#fb7185';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(displayText, w / 2, h / 2 + 1, w - padX);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const mat = new THREE.SpriteMaterial({
    map: tex,
    depthTest: false,
    depthWrite: false,
    transparent: true,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.userData.__aspect = w / h;
  return sprite;
}

/**
 * Build 3D pin markers and floating label flags along the active profile for user-placed named points.
 */
export function buildProfileAnnotations3DVisual(
  annotations: import('../types/geospatial').ProfilePointAnnotation[],
  horizontalLength: number,
  verticalExaggeration: number,
  highlightedId?: string | null,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'elevation-profile-annotations-3d';
  if (annotations.length === 0) return group;

  const exag = Math.max(0.01, verticalExaggeration);
  const scaleRef = Math.max(12, horizontalLength);
  const lift = Math.max(0.15, Math.min(1.6, scaleRef * 0.0028));
  const radius = Math.max(0.55, Math.min(4.8, scaleRef * 0.0095));
  const stemHeight = Math.max(2.2, Math.min(22, scaleRef * 0.042));

  for (const pt of annotations) {
    const isHi = highlightedId === pt.id;
    const baseY = pt.localY * exag + lift;
    const anchor = new THREE.Vector3(pt.localX, baseY, pt.localZ);

    // Anchor marker sphere on the profile surface (unit radius scaled dynamically with zoom)
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(1, 16, 16),
      new THREE.MeshBasicMaterial({
        color: isHi ? 0xfef08a : 0xf43f5e,
        depthTest: false,
      }),
    );
    dot.position.copy(anchor);
    dot.scale.setScalar(isHi ? radius * 1.3 : radius);
    dot.renderOrder = 23;
    group.add(dot);

    // Unit-height vertical leader stem scaled dynamically with zoom
    const stemGeom = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 1, 0),
    ]);
    const stemMat = new THREE.LineBasicMaterial({
      color: isHi ? 0xfef08a : 0xfb7185,
      depthTest: false,
      transparent: true,
      opacity: 0.9,
    });
    const stem = new THREE.Line(stemGeom, stemMat);
    stem.position.copy(anchor);
    stem.scale.set(1, stemHeight, 1);
    stem.renderOrder = 22;
    group.add(stem);

    // Floating billboard sprite with the point's custom name
    const sprite = createLabelSprite(pt.name, isHi);
    const spriteH = Math.max(1.8, Math.min(15, scaleRef * 0.026));
    const aspect = (sprite.userData.__aspect as number) || 2.5;
    sprite.scale.set(spriteH * aspect, spriteH, 1);
    sprite.position.set(anchor.x, anchor.y + stemHeight + spriteH * 0.52, anchor.z);
    sprite.renderOrder = 24;
    sprite.userData.__zoomScaledPin = {
      anchor,
      sprite,
      stem,
      dot,
      aspect,
      spritePx: isHi ? 30 : 26,
      stemPx: isHi ? 30 : 26,
      dotPx: isHi ? 6.5 : 5.2,
    };
    group.add(sprite);
  }

  return group;
}
