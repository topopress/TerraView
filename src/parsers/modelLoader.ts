import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import type { GeoPoint, ModelLayerMeta } from '../types/geospatial';
import {
  createEmptyBounds,
  expandBounds,
  getSpatialReferenceInfo,
  localEnuToWgs84,
} from '../geospatial/geoMath';
import type { ParsedModelResult } from './slpkParser';

export async function parseStandard3DModel(
  fileName: string,
  bytes: Uint8Array,
  worldOrigin: GeoPoint,
): Promise<ParsedModelResult> {
  const lower = fileName.toLowerCase();
  let group: THREE.Group;
  let format: 'glb' | 'gltf' | 'obj' = 'glb';

  if (lower.endsWith('.obj')) {
    format = 'obj';
    const text = new TextDecoder('utf-8').decode(bytes);
    const objLoader = new OBJLoader();
    group = objLoader.parse(text);
    group.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        if (!mesh.material) {
          mesh.material = new THREE.MeshStandardMaterial({
            color: 0xcbd5e1,
            roughness: 0.72,
            metalness: 0.1,
          });
        }
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });
  } else {
    format = lower.endsWith('.gltf') ? 'gltf' : 'glb';
    const gltfLoader = new GLTFLoader();
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    group = await new Promise<THREE.Group>((resolve, reject) => {
      gltfLoader.parse(
        copy.buffer,
        '',
        (gltf) => {
          gltf.scene.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              child.castShadow = true;
              child.receiveShadow = true;
            }
          });
          resolve(gltf.scene);
        },
        (err) => reject(err instanceof Error ? err : new Error('Failed to parse GLTF/GLB model.')),
      );
    });
  }

  let meshCount = 0;
  let triangleCount = 0;
  let vertexCount = 0;
  let textured = false;

  group.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      meshCount++;
      const posAttr = mesh.geometry.getAttribute('position');
      if (posAttr) {
        vertexCount += posAttr.count;
        triangleCount += mesh.geometry.index
          ? Math.floor(mesh.geometry.index.count / 3)
          : Math.floor(posAttr.count / 3);
      }
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if ((m as THREE.MeshStandardMaterial).map) textured = true;
      }
      mesh.userData.layerName = fileName;
    }
  });

  const box = new THREE.Box3().setFromObject(group);
  const bounds = createEmptyBounds();
  if (!box.isEmpty()) {
    const minGeo = localEnuToWgs84({ x: box.min.x, y: box.min.y, z: box.min.z }, worldOrigin);
    const maxGeo = localEnuToWgs84({ x: box.max.x, y: box.max.y, z: box.max.z }, worldOrigin);
    expandBounds(bounds, minGeo);
    expandBounds(bounds, maxGeo);
  } else {
    expandBounds(bounds, worldOrigin);
  }

  const meta: ModelLayerMeta = {
    id: `model-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: fileName.replace(/\.(glb|gltf|obj)$/i, ''),
    format,
    visible: true,
    opacity: 1,
    verticalOffset: 0,
    wireframe: false,
    origin: { ...worldOrigin },
    spatialReference: getSpatialReferenceInfo(4326),
    bounds,
    stats: {
      nodeCount: 1,
      meshCount,
      triangleCount,
      vertexCount,
      fileSizeBytes: bytes.byteLength,
      textured,
    },
    notes: 'Anchored to active WGS84 scene origin. Adjust elevation offset or origin in Geolocation tab.',
  };

  return { meta, group };
}
