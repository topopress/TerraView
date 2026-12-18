import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import type {
  ElevationUnit,
  GeometryDrawTool,
  GeometryKind,
  GeometryMeasurements,
  GeometryVertex,
  SceneGeometryFeature,
} from '../types/geospatial';

const SQ_METERS_TO_SQ_FEET = 10.763910416709722;
const SQ_FEET_PER_ACRE = 43560;
const SQ_METERS_PER_HECTARE = 10000;
const RAD2DEG = 180 / Math.PI;

export const GEOMETRY_COLORS: Record<GeometryKind, string[]> = {
  point: ['#f43f5e', '#f59e0b', '#38bdf8', '#a855f7', '#10b981'],
  line: ['#38bdf8', '#f59e0b', '#2dd4bf', '#f43f5e', '#a855f7'],
  polygon: ['#10b981', '#38bdf8', '#f59e0b', '#a855f7', '#f43f5e'],
};

export function pickDefaultGeometryColor(kind: GeometryKind, index: number): string {
  const palette = GEOMETRY_COLORS[kind];
  return palette[index % palette.length];
}

export function cycleGeometryColor(kind: GeometryKind, currentColor: string): string {
  const palette = GEOMETRY_COLORS[kind];
  const idx = palette.indexOf(currentColor);
  return palette[(idx + 1) % palette.length];
}

/**
 * Compute exact 2D and 3D engineering measurements for a Point, Polyline, or Polygon.
 * Local coordinates are unexaggerated ENU meters (x = East, y = Up, z = South).
 */
export function computeGeometryMeasurements(
  kind: GeometryKind,
  vertices: GeometryVertex[],
): GeometryMeasurements {
  if (vertices.length === 0) {
    return {
      horizontalLengthMeters: 0,
      slopeLengthMeters: 0,
      deltaElevationMeters: 0,
      avgSlopePercent: 0,
      perimeter2DMeters: 0,
      perimeter3DMeters: 0,
      area2DSqMeters: 0,
      area3DSqMeters: 0,
      minElevationMeters: 0,
      maxElevationMeters: 0,
      meanElevationMeters: 0,
    };
  }

  let minElev = Infinity;
  let maxElev = -Infinity;
  let sumElev = 0;

  for (const v of vertices) {
    const z = v.geo.alt;
    if (z < minElev) minElev = z;
    if (z > maxElev) maxElev = z;
    sumElev += z;
  }

  const meanElev = sumElev / vertices.length;
  const first = vertices[0];
  const last = vertices[vertices.length - 1];
  const deltaElevationMeters = last.geo.alt - first.geo.alt;

  let horizLen = 0;
  let slopeLen = 0;

  for (let i = 0; i < vertices.length - 1; i++) {
    const a = vertices[i].local;
    const b = vertices[i + 1].local;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    horizLen += Math.hypot(dx, dz);
    slopeLen += Math.hypot(dx, dy, dz);
  }

  let bearingDeg: number | undefined;
  if (vertices.length >= 2) {
    const dx = last.local[0] - first.local[0];
    const dNorth = -(last.local[2] - first.local[2]);
    if (Math.hypot(dx, dNorth) > 1e-6) {
      let az = Math.atan2(dx, dNorth) * RAD2DEG;
      if (az < 0) az += 360;
      bearingDeg = az;
    }
  }

  const avgSlopePercent = horizLen > 1e-4 ? (deltaElevationMeters / horizLen) * 100 : 0;

  let perimeter2D = horizLen;
  let perimeter3D = slopeLen;
  let area2D = 0;
  let area3D = 0;

  if (kind === 'polygon' && vertices.length >= 3) {
    // Close the ring from last vertex back to first
    const dxClose = first.local[0] - last.local[0];
    const dyClose = first.local[1] - last.local[1];
    const dzClose = first.local[2] - last.local[2];
    perimeter2D += Math.hypot(dxClose, dzClose);
    perimeter3D += Math.hypot(dxClose, dyClose, dzClose);

    // 2D planimetric area via Shoelace formula in (East, North) meters
    let shoelace = 0;
    const contour2D: THREE.Vector2[] = [];
    for (let i = 0; i < vertices.length; i++) {
      const curr = vertices[i].local;
      const next = vertices[(i + 1) % vertices.length].local;
      const x1 = curr[0];
      const y1 = -curr[2];
      const x2 = next[0];
      const y2 = -next[2];
      shoelace += x1 * y2 - x2 * y1;
      contour2D.push(new THREE.Vector2(x1, y1));
    }
    area2D = Math.abs(shoelace) * 0.5;

    // 3D triangulated surface area via ear-clipping (handles concave & sloped polygons)
    const tris = THREE.ShapeUtils.triangulateShape(contour2D, []);
    const pA = new THREE.Vector3();
    const pB = new THREE.Vector3();
    const pC = new THREE.Vector3();
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    const cross = new THREE.Vector3();

    for (const [iA, iB, iC] of tris) {
      const va = vertices[iA]?.local;
      const vb = vertices[iB]?.local;
      const vc = vertices[iC]?.local;
      if (!va || !vb || !vc) continue;
      pA.set(va[0], va[1], va[2]);
      pB.set(vb[0], vb[1], vb[2]);
      pC.set(vc[0], vc[1], vc[2]);
      e1.subVectors(pB, pA);
      e2.subVectors(pC, pA);
      cross.crossVectors(e1, e2);
      area3D += cross.length() * 0.5;
    }
    if (area3D < area2D) area3D = area2D;
  }

  return {
    horizontalLengthMeters: horizLen,
    slopeLengthMeters: slopeLen,
    deltaElevationMeters,
    avgSlopePercent,
    bearingDeg,
    perimeter2DMeters: perimeter2D,
    perimeter3DMeters: perimeter3D,
    area2DSqMeters: area2D,
    area3DSqMeters: area3D,
    minElevationMeters: minElev,
    maxElevationMeters: maxElev,
    meanElevationMeters: meanElev,
  };
}

/**
 * Format an area in m² (and hectares when large) or ft² (and acres when >= 0.1 ac).
 */
export function formatArea(sqMeters: number, unit: ElevationUnit): string {
  if (!Number.isFinite(sqMeters) || sqMeters <= 0) {
    return unit === 'ft' ? '0.0 ft²' : '0.0 m²';
  }
  if (unit === 'ft') {
    const sqFt = sqMeters * SQ_METERS_TO_SQ_FEET;
    const base = `${sqFt.toLocaleString(undefined, { maximumFractionDigits: sqFt >= 1000 ? 0 : 1 })} ft²`;
    if (sqFt >= SQ_FEET_PER_ACRE * 0.1) {
      const acres = sqFt / SQ_FEET_PER_ACRE;
      return `${base} (${acres.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ac)`;
    }
    return base;
  }
  const base = `${sqMeters.toLocaleString(undefined, { maximumFractionDigits: sqMeters >= 1000 ? 0 : 1 })} m²`;
  if (sqMeters >= SQ_METERS_PER_HECTARE * 0.5) {
    const ha = sqMeters / SQ_METERS_PER_HECTARE;
    return `${base} (${ha.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ha)`;
  }
  return base;
}

function createGeometryLabelSprite(
  text: string,
  accentHex: string,
  isHighlighted: boolean,
): THREE.Sprite {
  const displayText = text.trim() || 'Feature';
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const fontSize = 28;
  const font = `700 ${fontSize}px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif`;

  let textW = 120;
  if (ctx) {
    ctx.font = font;
    textW = Math.ceil(ctx.measureText(displayText).width);
  }

  const padX = 20;
  const padY = 10;
  const w = Math.min(540, Math.max(92, textW + padX * 2));
  const h = fontSize + padY * 2;
  canvas.width = w;
  canvas.height = h;

  if (ctx) {
    const r = 10;
    ctx.fillStyle = isHighlighted ? accentHex : 'rgba(13, 18, 28, 0.92)';
    ctx.beginPath();
    ctx.roundRect(2, 2, w - 4, h - 4, r);
    ctx.fill();

    ctx.strokeStyle = isHighlighted ? '#fef08a' : accentHex;
    ctx.lineWidth = 3.2;
    ctx.stroke();

    ctx.fillStyle = isHighlighted ? '#0f172a' : '#ffffff';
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

function getPolylineMidpoint(vertices: GeometryVertex[], exag: number): THREE.Vector3 {
  if (vertices.length === 0) return new THREE.Vector3();
  if (vertices.length === 1) {
    const v = vertices[0].local;
    return new THREE.Vector3(v[0], v[1] * exag, v[2]);
  }
  const segLens: number[] = [];
  let total = 0;
  for (let i = 0; i < vertices.length - 1; i++) {
    const a = vertices[i].local;
    const b = vertices[i + 1].local;
    const len = Math.hypot(b[0] - a[0], (b[1] - a[1]) * exag, b[2] - a[2]);
    segLens.push(len);
    total += len;
  }
  const half = total * 0.5;
  let acc = 0;
  for (let i = 0; i < segLens.length; i++) {
    if (acc + segLens[i] >= half || i === segLens.length - 1) {
      const u = segLens[i] > 1e-6 ? Math.max(0, Math.min(1, (half - acc) / segLens[i])) : 0.5;
      const a = vertices[i].local;
      const b = vertices[i + 1].local;
      return new THREE.Vector3(
        THREE.MathUtils.lerp(a[0], b[0], u),
        THREE.MathUtils.lerp(a[1], b[1], u) * exag,
        THREE.MathUtils.lerp(a[2], b[2], u),
      );
    }
    acc += segLens[i];
  }
  const mid = vertices[Math.floor(vertices.length / 2)].local;
  return new THREE.Vector3(mid[0], mid[1] * exag, mid[2]);
}

function getPolygonCentroid(vertices: GeometryVertex[], exag: number): THREE.Vector3 {
  if (vertices.length === 0) return new THREE.Vector3();
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (const v of vertices) {
    sx += v.local[0];
    sy += v.local[1] * exag;
    sz += v.local[2];
  }
  return new THREE.Vector3(sx / vertices.length, sy / vertices.length, sz / vertices.length);
}

export interface ZoomScaledPinData {
  anchor: THREE.Vector3;
  sprite: THREE.Sprite;
  stem: THREE.Line;
  dot?: THREE.Mesh;
  aspect: number;
  spritePx: number;
  stemPx: number;
  dotPx?: number;
}

/**
 * Dynamically rescale all zoom-responsive 3D labels, leader stems, and pin dots
 * based on each marker's distance to the active camera so labels stay crisp and legible at any zoom level.
 */
export function updateZoomScaledLabels(
  root: THREE.Object3D,
  camera: THREE.PerspectiveCamera,
  viewportHeightPx: number,
): void {
  const safeH = Math.max(240, viewportHeightPx);
  const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5);
  const scaleFactor = (2 * tanHalfFov) / safeH;

  root.traverse((obj) => {
    const pin = obj.userData.__zoomScaledPin as ZoomScaledPinData | undefined;
    if (!pin) return;

    const dist = Math.max(0.2, camera.position.distanceTo(pin.anchor));
    const worldPerPx = dist * scaleFactor;

    const spriteH = Math.max(0.06, pin.spritePx * worldPerPx);
    const stemH = Math.max(0.06, pin.stemPx * worldPerPx);

    pin.stem.position.copy(pin.anchor);
    pin.stem.scale.set(1, stemH, 1);

    pin.sprite.scale.set(spriteH * pin.aspect, spriteH, 1);
    pin.sprite.position.set(
      pin.anchor.x,
      pin.anchor.y + stemH + spriteH * 0.52,
      pin.anchor.z,
    );

    if (pin.dot && pin.dotPx) {
      const dotR = Math.max(0.03, pin.dotPx * worldPerPx);
      pin.dot.scale.setScalar(dotR);
    }
  });
}

function addLabelPin(
  group: THREE.Group,
  anchor: THREE.Vector3,
  text: string,
  colorHex: string,
  stemHeight: number,
  spriteHeight: number,
  isHighlighted: boolean,
  dot?: THREE.Mesh,
  dotPx?: number,
): void {
  // Unit-height vertical stem scaled dynamically each frame by updateZoomScaledLabels
  const stemGeom = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 1, 0),
  ]);
  const stemMat = new THREE.LineBasicMaterial({
    color: isHighlighted ? 0xfef08a : new THREE.Color(colorHex),
    depthTest: false,
    transparent: true,
    opacity: 0.92,
  });
  const stem = new THREE.Line(stemGeom, stemMat);
  stem.position.copy(anchor);
  stem.scale.set(1, stemHeight, 1);
  stem.renderOrder = 22;
  group.add(stem);

  const sprite = createGeometryLabelSprite(text, colorHex, isHighlighted);
  const aspect = (sprite.userData.__aspect as number) || 2.6;
  sprite.scale.set(spriteHeight * aspect, spriteHeight, 1);
  sprite.position.set(anchor.x, anchor.y + stemHeight + spriteHeight * 0.52, anchor.z);
  sprite.renderOrder = 25;
  group.add(sprite);

  const pinData: ZoomScaledPinData = {
    anchor: anchor.clone(),
    sprite,
    stem,
    dot,
    aspect,
    spritePx: isHighlighted ? 30 : 26,
    stemPx: isHighlighted ? 30 : 26,
    dotPx,
  };
  sprite.userData.__zoomScaledPin = pinData;
}

function addFilledPolygonMesh(
  group: THREE.Group,
  vertices: GeometryVertex[],
  exag: number,
  lift: number,
  colorHex: string,
  opacity: number,
): void {
  if (vertices.length < 3) return;
  const contour2D = vertices.map((v) => new THREE.Vector2(v.local[0], -v.local[2]));
  const tris = THREE.ShapeUtils.triangulateShape(contour2D, []);
  if (tris.length === 0) return;

  const positions: number[] = [];
  for (const [iA, iB, iC] of tris) {
    const va = vertices[iA]?.local;
    const vb = vertices[iB]?.local;
    const vc = vertices[iC]?.local;
    if (!va || !vb || !vc) continue;
    positions.push(
      va[0], va[1] * exag + lift * 0.6, va[2],
      vb[0], vb[1] * exag + lift * 0.6, vb[2],
      vc[0], vc[1] * exag + lift * 0.6, vc[2],
    );
  }
  if (positions.length === 0) return;

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const mat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(colorHex),
    transparent: true,
    opacity,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.renderOrder = 16;
  group.add(mesh);
}

export interface SceneGeometry3DResult {
  group: THREE.Group;
  lineMaterials: LineMaterial[];
}

/**
 * Build 3D geometry overlays (Points, Polylines, Polygons + floating name labels + live drawing draft).
 */
export function buildSceneGeometryVisual(
  features: SceneGeometryFeature[],
  draftTool: GeometryDrawTool,
  draftVertices: GeometryVertex[],
  verticalExaggeration: number,
  resolution: THREE.Vector2,
  sceneRadius: number,
  highlightedId?: string | null,
): SceneGeometry3DResult {
  const group = new THREE.Group();
  group.name = 'user-geometry-3d';
  const lineMaterials: LineMaterial[] = [];

  const exag = Math.max(0.01, verticalExaggeration);
  const scaleRef = Math.max(24, Math.min(800, sceneRadius));
  const lift = Math.max(0.14, Math.min(1.4, scaleRef * 0.0025));
  const dotRadius = Math.max(0.42, Math.min(4.2, scaleRef * 0.0085));
  const vertexDotRadius = dotRadius * 0.25;
  const stemHeight = Math.max(2.4, Math.min(24, scaleRef * 0.045));
  const spriteHeight = Math.max(1.9, Math.min(16, scaleRef * 0.028));

  // 1. Saved Geometry Features
  for (const feat of features) {
    if (!feat.visible || feat.vertices.length === 0) continue;
    const isHi = highlightedId === feat.id;
    const colorObj = new THREE.Color(isHi ? '#fde047' : feat.color);

    if (feat.kind === 'point') {
      const v = feat.vertices[0].local;
      const anchor = new THREE.Vector3(v[0], v[1] * exag + lift, v[2]);
      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(1, 16, 16),
        new THREE.MeshBasicMaterial({ color: colorObj, depthTest: false }),
      );
      sphere.position.copy(anchor);
      sphere.scale.setScalar(isHi ? dotRadius * 1.4 : dotRadius * 1.15);
      sphere.renderOrder = 23;
      group.add(sphere);

      addLabelPin(
        group,
        anchor,
        feat.name,
        feat.color,
        stemHeight,
        spriteHeight,
        isHi,
        sphere,
        isHi ? 6.5 : 5.2,
      );
    } else if (feat.kind === 'line') {
      const flatPos: number[] = [];
      for (const vert of feat.vertices) {
        const v = vert.local;
        const y = v[1] * exag + lift;
        flatPos.push(v[0], y, v[2]);

        const dot = new THREE.Mesh(
          new THREE.SphereGeometry(vertexDotRadius * (isHi ? 1.15 : 0.88), 14, 14),
          new THREE.MeshBasicMaterial({ color: colorObj, depthTest: false }),
        );
        dot.position.set(v[0], y, v[2]);
        dot.renderOrder = 22;
        group.add(dot);
      }

      if (flatPos.length >= 6) {
        const lineGeom = new LineGeometry();
        lineGeom.setPositions(flatPos);
        const lineMat = new LineMaterial({
          color: colorObj.getHex(),
          linewidth: isHi ? 4.4 : 3.2,
          depthTest: false,
          resolution: resolution.clone(),
        });
        const line = new Line2(lineGeom, lineMat);
        line.renderOrder = 20;
        group.add(line);
        lineMaterials.push(lineMat);
      }

      const midAnchor = getPolylineMidpoint(feat.vertices, exag);
      midAnchor.y += lift;
      addLabelPin(group, midAnchor, feat.name, feat.color, stemHeight * 0.9, spriteHeight, isHi);
    } else if (feat.kind === 'polygon') {
      addFilledPolygonMesh(group, feat.vertices, exag, lift, feat.color, isHi ? 0.36 : 0.22);

      const flatPos: number[] = [];
      for (const vert of feat.vertices) {
        const v = vert.local;
        const y = v[1] * exag + lift;
        flatPos.push(v[0], y, v[2]);

        const dot = new THREE.Mesh(
          new THREE.SphereGeometry(vertexDotRadius * (isHi ? 1.15 : 0.85), 14, 14),
          new THREE.MeshBasicMaterial({ color: colorObj, depthTest: false }),
        );
        dot.position.set(v[0], y, v[2]);
        dot.renderOrder = 22;
        group.add(dot);
      }

      // Close loop back to first vertex
      if (feat.vertices.length >= 3) {
        const first = feat.vertices[0].local;
        flatPos.push(first[0], first[1] * exag + lift, first[2]);
      }

      if (flatPos.length >= 6) {
        const lineGeom = new LineGeometry();
        lineGeom.setPositions(flatPos);
        const lineMat = new LineMaterial({
          color: colorObj.getHex(),
          linewidth: isHi ? 4.2 : 3.0,
          depthTest: false,
          resolution: resolution.clone(),
        });
        const line = new Line2(lineGeom, lineMat);
        line.renderOrder = 20;
        group.add(line);
        lineMaterials.push(lineMat);
      }

      const centroid = getPolygonCentroid(feat.vertices, exag);
      centroid.y += lift;
      addLabelPin(group, centroid, feat.name, feat.color, stemHeight * 0.95, spriteHeight, isHi);
    }
  }

  // 2. Live In-Progress Draft (Line or Polygon)
  if ((draftTool === 'line' || draftTool === 'polygon') && draftVertices.length > 0) {
    const draftHex = draftTool === 'polygon' ? '#34d399' : '#38bdf8';
    const draftColor = new THREE.Color(draftHex);

    if (draftTool === 'polygon' && draftVertices.length >= 3) {
      addFilledPolygonMesh(group, draftVertices, exag, lift, draftHex, 0.2);
    }

    const flatPos: number[] = [];
    draftVertices.forEach((vert, idx) => {
      const v = vert.local;
      const y = v[1] * exag + lift;
      flatPos.push(v[0], y, v[2]);

      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(vertexDotRadius * (idx === 0 ? 1.25 : 0.95), 14, 14),
        new THREE.MeshBasicMaterial({
          color: idx === 0 ? 0xfef08a : draftColor.getHex(),
          depthTest: false,
        }),
      );
      dot.position.set(v[0], y, v[2]);
      dot.renderOrder = 24;
      group.add(dot);
    });

    if (draftTool === 'polygon' && draftVertices.length >= 3) {
      const first = draftVertices[0].local;
      flatPos.push(first[0], first[1] * exag + lift, first[2]);
    }

    if (flatPos.length >= 6) {
      const lineGeom = new LineGeometry();
      lineGeom.setPositions(flatPos);
      const lineMat = new LineMaterial({
        color: 0xfef08a,
        linewidth: 3.2,
        depthTest: false,
        resolution: resolution.clone(),
      });
      const line = new Line2(lineGeom, lineMat);
      line.renderOrder = 21;
      group.add(line);
      lineMaterials.push(lineMat);
    }
  }

  return { group, lineMaterials };
}
