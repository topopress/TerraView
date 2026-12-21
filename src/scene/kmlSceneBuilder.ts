import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import type { GeoPoint, KmlLayerMeta } from '../types/geospatial';
import { wgs84ToLocalEnu } from '../geospatial/geoMath';

const _downDir = new THREE.Vector3(0, -1, 0);
const _rayOrigin = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _dummy = new THREE.Object3D();

/**
 * Sample the Y elevation of loaded 3D models at a given local (x, z) coordinate
 * for `relativeToGround` and `snapToMesh` KML altitude modes.
 */
function sampleSurfaceElevation(
  x: number,
  z: number,
  modelsGroup: THREE.Group,
  fallbackY = 0,
): number {
  if (modelsGroup.children.length === 0) return fallbackY;
  _rayOrigin.set(x, 4000, z);
  _raycaster.set(_rayOrigin, _downDir);
  const hits = _raycaster.intersectObject(modelsGroup, true);
  for (const hit of hits) {
    if (hit.object.visible) {
      return hit.point.y;
    }
  }
  return fallbackY;
}

export interface BuiltKmlOverlay {
  group: THREE.Group;
  lineMaterials: LineMaterial[];
}

/**
 * Build a Three.js Group containing crisp, true-width 3D linework (`Line2`),
 * optional elevation drop-curtains, survey vertices (`InstancedMesh`), and point pins
 * accurately projected in WGS84 -> Local ENU tangent space.
 */
export function buildKmlOverlayGroup(
  layer: KmlLayerMeta,
  worldOrigin: GeoPoint,
  modelsGroup: THREE.Group,
  verticalExaggeration: number,
  resolution: THREE.Vector2,
): BuiltKmlOverlay {
  const group = new THREE.Group();
  group.name = `kml-layer-${layer.id}`;
  group.visible = layer.visible;

  const lineMaterials: LineMaterial[] = [];
  const allVertexPositions: THREE.Vector3[] = [];

  // Ensure world matrices on models are fresh if raycasting surface elevations
  const needsSurfaceSample =
    layer.altitudeModeOverride === 'relativeToGround' ||
    layer.altitudeModeOverride === 'snapToMesh' ||
    layer.showCurtains ||
    layer.features.some(
      (f) => f.altitudeMode === 'relativeToGround' || f.altitudeMode === 'clampToGround',
    );

  if (needsSurfaceSample) {
    modelsGroup.updateMatrixWorld(true);
  }

  for (const feature of layer.features) {
    const colorHex = layer.colorOverride ?? feature.color;
    const color = new THREE.Color(colorHex);
    const effectiveOpacity = Math.max(0.08, Math.min(1, feature.opacity * layer.opacity));

    const effectiveMode =
      layer.altitudeModeOverride === 'file' ? feature.altitudeMode : layer.altitudeModeOverride;

    const projectedPoints: THREE.Vector3[] = [];
    const groundElevations: number[] = [];

    for (const pt of feature.coordinates) {
      const local = wgs84ToLocalEnu(pt, worldOrigin);
      let finalY = local.y;

      let groundY = 0;
      if (
        effectiveMode === 'relativeToGround' ||
        effectiveMode === 'snapToMesh' ||
        effectiveMode === 'clampToGround' ||
        layer.showCurtains
      ) {
        // Sample surface in un-exaggerated local space
        const sampled = sampleSurfaceElevation(local.x, local.z, modelsGroup, 0);
        groundY = sampled / Math.max(0.01, verticalExaggeration);
      }

      if (effectiveMode === 'relativeToGround') {
        finalY = groundY + pt.alt;
      } else if (effectiveMode === 'snapToMesh' || effectiveMode === 'clampToGround') {
        finalY = groundY + 0.35;
      } else {
        // 'absolute' (true ellipsoidal / MSL elevation from KML)
        finalY = local.y;
      }

      finalY = (finalY + layer.verticalOffset) * verticalExaggeration;
      const v = new THREE.Vector3(local.x, finalY, local.z);
      projectedPoints.push(v);
      groundElevations.push(groundY * verticalExaggeration);
      allVertexPositions.push(v);
    }

    if (feature.geometryType === 'Point' && projectedPoints.length > 0) {
      const pt = projectedPoints[0];
      const baseY = groundElevations[0];

      // Survey pin head
      const pinHead = new THREE.Mesh(
        new THREE.OctahedronGeometry(1.15, 0),
        new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 0.35,
          roughness: 0.3,
          metalness: 0.4,
          transparent: effectiveOpacity < 1,
          opacity: effectiveOpacity,
        }),
      );
      pinHead.position.copy(pt);
      pinHead.userData.layerName = `${layer.name} · ${feature.name}`;
      group.add(pinHead);

      // Vertical elevation drop stem if above ground
      if (pt.y - baseY > 0.5) {
        const stemHeight = pt.y - baseY;
        const stem = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.08, stemHeight, 6),
          new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity: effectiveOpacity * 0.65,
          }),
        );
        stem.position.set(pt.x, baseY + stemHeight / 2, pt.z);
        group.add(stem);
      }
      continue;
    }

    if (projectedPoints.length < 2) continue;

    // Close loop for Polygons if needed
    const linePts = [...projectedPoints];
    const groundPts = [...groundElevations];
    if (
      feature.geometryType === 'Polygon' &&
      linePts[0].distanceTo(linePts[linePts.length - 1]) > 0.01
    ) {
      linePts.push(linePts[0].clone());
      groundPts.push(groundPts[0]);
    }

    // 1. Fat crisp 3D Line2
    const flatCoords: number[] = [];
    for (const p of linePts) {
      flatCoords.push(p.x, p.y, p.z);
    }

    const lineGeom = new LineGeometry();
    lineGeom.setPositions(flatCoords);

    const lineMat = new LineMaterial({
      color: color.getHex(),
      linewidth: Math.max(1.5, Math.min(10, feature.width * layer.lineWidthScale)),
      transparent: effectiveOpacity < 1,
      opacity: effectiveOpacity,
      depthTest: true,
      depthWrite: false,
      resolution: resolution.clone(),
    });
    lineMaterials.push(lineMat);

    const line2 = new Line2(lineGeom, lineMat);
    line2.computeLineDistances();
    line2.renderOrder = 6;
    line2.userData.layerName = `${layer.name} · ${feature.name}`;
    group.add(line2);

    // 2. Optional Elevation Drop-Curtain Wall (visualizes true 3D height above terrain/model)
    if (layer.showCurtains) {
      const segCount = linePts.length - 1;
      const curtainPositions = new Float32Array(segCount * 6 * 3);
      let cursor = 0;

      for (let i = 0; i < segCount; i++) {
        const a = linePts[i];
        const b = linePts[i + 1];
        const gA = Math.min(a.y - 0.1, groundPts[i]);
        const gB = Math.min(b.y - 0.1, groundPts[i + 1]);

        // Triangle 1: a -> b -> bGround
        curtainPositions[cursor++] = a.x;
        curtainPositions[cursor++] = a.y;
        curtainPositions[cursor++] = a.z;
        curtainPositions[cursor++] = b.x;
        curtainPositions[cursor++] = b.y;
        curtainPositions[cursor++] = b.z;
        curtainPositions[cursor++] = b.x;
        curtainPositions[cursor++] = gB;
        curtainPositions[cursor++] = b.z;

        // Triangle 2: a -> bGround -> aGround
        curtainPositions[cursor++] = a.x;
        curtainPositions[cursor++] = a.y;
        curtainPositions[cursor++] = a.z;
        curtainPositions[cursor++] = b.x;
        curtainPositions[cursor++] = gB;
        curtainPositions[cursor++] = b.z;
        curtainPositions[cursor++] = a.x;
        curtainPositions[cursor++] = gA;
        curtainPositions[cursor++] = a.z;
      }

      const curtainGeom = new THREE.BufferGeometry();
      curtainGeom.setAttribute('position', new THREE.BufferAttribute(curtainPositions, 3));
      const curtainMat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: Math.min(0.24, effectiveOpacity * 0.24),
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const curtainMesh = new THREE.Mesh(curtainGeom, curtainMat);
      curtainMesh.renderOrder = 4;
      group.add(curtainMesh);
    }
  }

  // 3. Optional Instanced Vertex Nodes (high performance even for 10,000+ survey vertices)
  if (layer.showVertices && allVertexPositions.length > 0) {
    const count = Math.min(allVertexPositions.length, 4000);
    const step = Math.max(1, Math.floor(allVertexPositions.length / count));
    const sampledCount = Math.ceil(allVertexPositions.length / step);

    const sphereGeom = new THREE.SphereGeometry(0.48, 8, 8);
    const nodeColor = new THREE.Color(layer.colorOverride ?? layer.features[0]?.color ?? '#f59e0b');
    const sphereMat = new THREE.MeshBasicMaterial({
      color: nodeColor,
      transparent: layer.opacity < 1,
      opacity: layer.opacity,
    });
    const instanced = new THREE.InstancedMesh(sphereGeom, sphereMat, sampledCount);
    let idx = 0;
    for (let i = 0; i < allVertexPositions.length && idx < sampledCount; i += step) {
      const p = allVertexPositions[i];
      _dummy.position.copy(p);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      instanced.setMatrixAt(idx++, _dummy.matrix);
    }
    instanced.instanceMatrix.needsUpdate = true;
    instanced.computeBoundingSphere();
    instanced.renderOrder = 7;
    group.add(instanced);
  }

  return { group, lineMaterials };
}

export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        const std = mat as THREE.MeshStandardMaterial;
        if (std.map && !std.map.userData?.__sharedTexture) std.map.dispose();
        if (std.normalMap && !std.normalMap.userData?.__sharedTexture) std.normalMap.dispose();
        if (std.roughnessMap && !std.roughnessMap.userData?.__sharedTexture) std.roughnessMap.dispose();
        mat.dispose();
      }
    }
  });
}
