import * as THREE from 'three';
import { gunzipSync, unzip } from 'fflate';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { GeoBounds, GeoPoint, ModelLayerMeta } from '../types/geospatial';
import {
  boundsCenter,
  createEmptyBounds,
  createI3sCrsConverter,
  expandBounds,
  localEnuToWgs84,
  wgs84ToLocalEnu,
  type CrsConverter,
} from '../geospatial/geoMath';
import { decodeI3sDracoMesh, isDracoCompressed } from './i3sDracoDecoder';

export interface ParsedModelResult {
  meta: ModelLayerMeta;
  group: THREE.Group;
}

interface I3sObb {
  center: [number, number, number];
  halfSize: [number, number, number];
  quaternion?: [number, number, number, number];
}

interface I3sNodeEntry {
  id: string;
  index?: number;
  children?: (string | number | { id?: string; href?: string })[];
  mbs?: [number, number, number, number];
  obb?: I3sObb;
  mesh?: {
    geometry?: {
      definition?: number;
      resource?: number;
      vertexCount?: number;
    };
    material?: {
      definition?: number;
      resource?: number;
    };
  };
  geometryData?: { href: string }[];
  textureData?: { href: string }[];
  lodSelection?: { metricType: string; maxError: number }[];
}

interface I3sGeometryBufferDef {
  offset?: number;
  compressedAttributes?: { encoding?: string; attributes?: string[] };
  position?: { type: string; component: number };
  normal?: { type: string; component: number };
  uv0?: { type: string; component: number };
  color?: { type: string; component: number };
  uvRegion?: { type: string; component: number };
  featureId?: { type: string; component: number; binding?: string };
  faceRange?: { type: string; component: number; binding?: string };
  [key: string]: unknown;
}

interface I3sSceneLayerDoc {
  id?: number | string;
  name?: string;
  alias?: string;
  layerType?: string;
  spatialReference?: {
    wkid?: number;
    latestWkid?: number;
    vcsWkid?: number;
    latestVcsWkid?: number;
    wkt?: string;
  };
  store?: {
    version?: string;
    extent?: number[];
    normalReferenceFrame?: string;
    defaultGeometrySchema?: {
      header?: { property: string; valueType: string }[];
      ordering?: string[];
      vertexAttributes?: Record<string, { valueType: string; valuesPerElement: number }>;
    };
  };
  geometryDefinitions?: {
    topology?: string;
    geometryBuffers?: I3sGeometryBufferDef[];
  }[];
  materialDefinitions?: {
    pbrMetallicRoughness?: {
      baseColorFactor?: number[];
      metallicFactor?: number;
      roughnessFactor?: number;
      baseColorTexture?: { textureSetDefinitionId?: number };
    };
    alphaMode?: string;
    doubleSided?: boolean;
  }[];
  textureSetDefinitions?: {
    formats?: { name: string; format: string }[];
  }[];
  nodePages?: {
    nodesPerPage?: number;
    rootIndex?: number;
  };
}

interface RawDecodedMesh {
  positions: Float32Array;
  normals: Float32Array | null;
  uvs: Float32Array | null;
  colors: Float32Array | null;
  indices: Uint32Array | Uint16Array | null;
  vertexCount: number;
  isFromDraco: boolean;
  hasI3sScale: boolean;
  scaleX: number;
  headerOffsetUsed?: number;
}

function unzipAsync(bytes: Uint8Array): Promise<Record<string, Uint8Array>> {
  return new Promise((resolve, reject) => {
    unzip(bytes, (err, result) => {
      if (err) reject(err);
      else resolve(result);
    });
  });
}

function maybeGunzip(data: Uint8Array): Uint8Array {
  if (data.length >= 2 && data[0] === 0x1f && data[1] === 0x8b) {
    try {
      return gunzipSync(data);
    } catch {
      return data;
    }
  }
  return data;
}

function decodeText(data: Uint8Array): string {
  return new TextDecoder('utf-8').decode(maybeGunzip(data));
}

function normalizeZipPath(p: string): string {
  const parts = p.replace(/\\/g, '/').split('/');
  const out: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (out.length > 0) out.pop();
    } else {
      out.push(part);
    }
  }
  return out.join('/').toLowerCase();
}

function buildEntryLookup(entries: Record<string, Uint8Array>): Map<string, Uint8Array> {
  const map = new Map<string, Uint8Array>();
  for (const [rawKey, value] of Object.entries(entries)) {
    map.set(normalizeZipPath(rawKey), value);
  }
  return map;
}

function findEntry(lookup: Map<string, Uint8Array>, candidates: string[]): Uint8Array | null {
  for (const candidate of candidates) {
    const norm = normalizeZipPath(candidate);
    const hit =
      lookup.get(norm) ??
      lookup.get(`${norm}.gz`) ??
      lookup.get(`${norm}.bin`) ??
      lookup.get(`${norm}.bin.gz`);
    if (hit) return hit;
  }
  return null;
}

function getTypeByteSize(valueType: string): number {
  switch (valueType) {
    case 'Float32':
    case 'UInt32':
    case 'Int32':
      return 4;
    case 'Float64':
    case 'UInt64':
    case 'Int64':
      return 8;
    case 'UInt16':
    case 'Int16':
      return 2;
    case 'UInt8':
    case 'Int8':
    default:
      return 1;
  }
}

/**
 * Determine the exact byte offset where vertex attributes begin in an uncompressed I3S binary buffer.
 * Handles both 3DObject (8-byte header: vertexCount + featureCount) and IntegratedMesh (4-byte or 8-byte header).
 */
function resolveUncompressedHeaderOffset(
  bytes: Uint8Array,
  view: DataView,
  bufDef: I3sGeometryBufferDef | undefined,
  sceneLayer: I3sSceneLayerDoc,
): { offset: number; vertexCount: number } | null {
  if (bytes.byteLength < 16) return null;

  const vertexCount = view.getUint32(0, true);
  if (vertexCount < 3 || vertexCount > 3_000_000 || vertexCount % 3 !== 0) return null;

  const schema = sceneLayer.store?.defaultGeometrySchema;

  // Check if byte 4..7 looks like a small integer featureCount vs an IEEE-754 Float32 coordinate
  const secondU32 = view.getUint32(4, true);
  const secondLooksLikeFeatureCount = secondU32 <= vertexCount;

  // Compute expected attribute stride per vertex
  let bytesPerVertex = 12;
  if (bufDef) {
    if (bufDef.normal) bytesPerVertex += 12;
    if (bufDef.uv0) bytesPerVertex += 8;
    if (bufDef.color) bytesPerVertex += 4;
    if (bufDef.uvRegion) bytesPerVertex += 8;
  } else if (schema?.ordering) {
    bytesPerVertex = 0;
    for (const key of schema.ordering) {
      if (key === 'position') bytesPerVertex += 12;
      else if (key === 'normal') bytesPerVertex += 12;
      else if (key === 'uv0') bytesPerVertex += 8;
      else if (key === 'color') bytesPerVertex += 4;
      else if (key === 'uvRegion') bytesPerVertex += 8;
    }
  }
  const expectedBody = vertexCount * bytesPerVertex;

  // Exact byte-length verification overrides ambiguous header metadata
  if (bytes.byteLength === 4 + expectedBody && !secondLooksLikeFeatureCount) {
    return { offset: 4, vertexCount };
  }
  if (bytes.byteLength === 8 + expectedBody && secondLooksLikeFeatureCount) {
    return { offset: 8, vertexCount };
  }

  // 1. Explicit offset from I3S 1.7+ geometryBuffer definition
  if (typeof bufDef?.offset === 'number' && bufDef.offset >= 4) {
    if (bufDef.offset + vertexCount * 12 <= bytes.byteLength) {
      // Guard against exporters writing offset:8 in JSON when binary actually has 4-byte header
      if (bufDef.offset === 8 && !secondLooksLikeFeatureCount && bytes.byteLength === 4 + expectedBody) {
        return { offset: 4, vertexCount };
      }
      return { offset: bufDef.offset, vertexCount };
    }
  }

  // 2. Explicit header schema from I3S 1.0-1.6 defaultGeometrySchema
  if (schema?.header && schema.header.length > 0) {
    const schemaOffset = schema.header.reduce((sum, h) => sum + getTypeByteSize(h.valueType), 0);
    if (schemaOffset >= 4 && schemaOffset + vertexCount * 12 <= bytes.byteLength) {
      if (schemaOffset === 8 && !secondLooksLikeFeatureCount && bytes.byteLength === 4 + expectedBody) {
        return { offset: 4, vertexCount };
      }
      return { offset: schemaOffset, vertexCount };
    }
  }

  const isIntegratedMesh =
    sceneLayer.layerType?.toLowerCase() === 'integratedmesh' &&
    !bufDef?.featureId &&
    !bufDef?.faceRange;

  const chosenOffset = !secondLooksLikeFeatureCount || (isIntegratedMesh && bytes.byteLength === 4 + expectedBody)
    ? 4
    : 8;
  if (chosenOffset + vertexCount * 12 <= bytes.byteLength) {
    return { offset: chosenOffset, vertexCount };
  }
  return null;
}

/**
 * Parse an uncompressed Esri I3S binary geometry file into raw attribute arrays (before CRS transform).
 */
function parseUncompressedI3sBinary(
  rawBytes: Uint8Array,
  bufDef: I3sGeometryBufferDef | undefined,
  sceneLayer: I3sSceneLayerDoc,
): RawDecodedMesh | null {
  const bytes = maybeGunzip(rawBytes);

  if (isDracoCompressed(bytes)) return null;
  if (bytes.byteLength < 16) return null;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerInfo = resolveUncompressedHeaderOffset(bytes, view, bufDef, sceneLayer);
  if (!headerInfo) return null;

  const { vertexCount } = headerInfo;
  let offset = headerInfo.offset;

  const posByteLen = vertexCount * 12;
  if (offset + posByteLen > bytes.byteLength) return null;

  const positions = new Float32Array(vertexCount * 3);
  let invalidCount = 0;
  for (let i = 0; i < vertexCount; i++) {
    const vx = view.getFloat32(offset + i * 12, true);
    const vy = view.getFloat32(offset + i * 12 + 4, true);
    const vz = view.getFloat32(offset + i * 12 + 8, true);
    if (
      !Number.isFinite(vx) ||
      !Number.isFinite(vy) ||
      !Number.isFinite(vz) ||
      Math.abs(vx) > 5e7 ||
      Math.abs(vy) > 5e7 ||
      Math.abs(vz) > 5e7
    ) {
      invalidCount++;
      positions[i * 3] = 0;
      positions[i * 3 + 1] = 0;
      positions[i * 3 + 2] = 0;
    } else {
      positions[i * 3] = vx;
      positions[i * 3 + 1] = vy;
      positions[i * 3 + 2] = vz;
    }
  }
  if (invalidCount > Math.max(2, vertexCount * 0.01)) {
    return null;
  }
  offset += posByteLen;

  // Respect exact declaration order of vertex attributes from bufDef or defaultGeometrySchema
  const schema = sceneLayer.store?.defaultGeometrySchema;
  const ordering: string[] = [];
  if (bufDef) {
    for (const key of Object.keys(bufDef)) {
      if (key === 'normal' || key === 'uv0' || key === 'color' || key === 'uvRegion') {
        if (bufDef[key]) ordering.push(key);
      }
    }
  } else if (schema?.ordering) {
    for (const key of schema.ordering) {
      if (key !== 'position') ordering.push(key);
    }
  } else {
    ordering.push('normal', 'uv0', 'color');
  }

  let normals: Float32Array | null = null;
  let uvs: Float32Array | null = null;
  let colors: Float32Array | null = null;

  for (const attr of ordering) {
    if (attr === 'normal') {
      const len = vertexCount * 12;
      if (offset + len <= bytes.byteLength) {
        normals = new Float32Array(vertexCount * 3);
        let badNormals = 0;
        for (let i = 0; i < vertexCount; i++) {
          const nx = view.getFloat32(offset + i * 12, true);
          const ny = view.getFloat32(offset + i * 12 + 4, true);
          const nz = view.getFloat32(offset + i * 12 + 8, true);
          const mag = Math.hypot(nx, ny, nz);
          if (!Number.isFinite(mag) || mag < 0.01 || mag > 10) {
            badNormals++;
            normals[i * 3] = 0;
            normals[i * 3 + 1] = 0;
            normals[i * 3 + 2] = 1;
          } else {
            normals[i * 3] = nx / mag;
            normals[i * 3 + 1] = ny / mag;
            normals[i * 3 + 2] = nz / mag;
          }
        }
        if (badNormals > vertexCount * 0.25) {
          normals = null;
        }
        offset += len;
      }
    } else if (attr === 'uv0') {
      const len = vertexCount * 8;
      if (offset + len <= bytes.byteLength) {
        uvs = new Float32Array(vertexCount * 2);
        for (let i = 0; i < vertexCount; i++) {
          const u = view.getFloat32(offset + i * 8, true);
          const v = view.getFloat32(offset + i * 8 + 4, true);
          uvs[i * 2] = Number.isFinite(u) ? u : 0;
          uvs[i * 2 + 1] = Number.isFinite(v) ? v : 0;
        }
        offset += len;
      }
    } else if (attr === 'color') {
      const len = vertexCount * 4;
      if (offset + len <= bytes.byteLength) {
        colors = new Float32Array(vertexCount * 3);
        for (let i = 0; i < vertexCount; i++) {
          colors[i * 3] = bytes[offset + i * 4] / 255;
          colors[i * 3 + 1] = bytes[offset + i * 4 + 1] / 255;
          colors[i * 3 + 2] = bytes[offset + i * 4 + 2] / 255;
        }
        offset += len;
      }
    } else if (attr === 'uvRegion') {
      const len = vertexCount * 8;
      if (offset + len <= bytes.byteLength) {
        if (uvs) {
          for (let i = 0; i < vertexCount; i++) {
            const uMin = view.getUint16(offset + i * 8, true) / 65535;
            const vMin = view.getUint16(offset + i * 8 + 2, true) / 65535;
            const uMax = view.getUint16(offset + i * 8 + 4, true) / 65535;
            const vMax = view.getUint16(offset + i * 8 + 6, true) / 65535;
            if (uMax > uMin && vMax > vMin) {
              const uFrac = ((uvs[i * 2] % 1) + 1) % 1;
              const vFrac = ((uvs[i * 2 + 1] % 1) + 1) % 1;
              uvs[i * 2] = uMin + uFrac * (uMax - uMin);
              uvs[i * 2 + 1] = vMin + vFrac * (vMax - vMin);
            }
          }
        }
        offset += len;
      }
    }
  }

  return {
    positions,
    normals,
    uvs,
    colors,
    indices: null,
    vertexCount,
    isFromDraco: false,
    hasI3sScale: false,
    scaleX: 1.0,
    headerOffsetUsed: headerInfo.offset,
  };
}

/**
 * Convert raw decoded I3S vertex positions into Three.js local ENU meters (+X East, +Y Up, -Z North)
 * while cleanly supporting Geographic Δdegrees, Projected US Survey Feet / Meters (with or without WKT),
 * and outlier triangle protection.
 */
function buildGeoreferencedBufferGeometry(
  decoded: RawDecodedMesh,
  rawNodeCenter: [number, number, number],
  nodeCenterWgs84: GeoPoint,
  nodeRadiusMeters: number,
  crs: CrsConverter,
  worldOrigin: GeoPoint,
): { geometry: THREE.BufferGeometry; coordMode: string } {
  const { vertexCount, positions, normals, uvs, colors, indices } = decoded;
  const outPositions = new Float32Array(vertexCount * 3);

  // Compute raw vertex bounds & centroid
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let sumX = 0;
  let sumY = 0;
  let sumZ = 0;
  for (let i = 0; i < vertexCount; i++) {
    const vx = positions[i * 3];
    const vy = positions[i * 3 + 1];
    const vz = positions[i * 3 + 2];
    if (vx < minX) minX = vx;
    if (vx > maxX) maxX = vx;
    if (vy < minY) minY = vy;
    if (vy > maxY) maxY = vy;
    sumX += vx;
    sumY += vy;
    sumZ += vz;
  }
  const meanX = sumX / vertexCount;
  const meanY = sumY / vertexCount;
  const meanZ = sumZ / vertexCount;
  const rawHalfSpanXY = Math.max((maxX - minX) / 2, (maxY - minY) / 2, 1e-12);

  // Detect if an exporter stored absolute CRS coordinates rather than offsets relative to nodeCenter
  const isAbsoluteInNode =
    Math.hypot(meanX, meanY) > Math.max(500, rawHalfSpanXY * 5) &&
    Math.hypot(meanX - rawNodeCenter[0], meanY - rawNodeCenter[1]) < Math.max(nodeRadiusMeters * 4, rawHalfSpanXY * 3);
  const subX = isAbsoluteInNode ? rawNodeCenter[0] : 0;
  const subY = isAbsoluteInNode ? rawNodeCenter[1] : 0;
  const subZ = isAbsoluteInNode ? rawNodeCenter[2] : 0;

  let verticesAreDeltaDegrees = false;
  if (crs.isGeographic) {
    if (decoded.hasI3sScale && decoded.scaleX > 0 && decoded.scaleX < 0.01) {
      verticesAreDeltaDegrees = true;
    } else if (nodeRadiusMeters > 1.0 && rawHalfSpanXY < 2.0) {
      const ratioAsMeters = rawHalfSpanXY / nodeRadiusMeters;
      const ratioAsDegrees = (rawHalfSpanXY * 111320) / nodeRadiusMeters;
      if (ratioAsMeters < 0.02 && ratioAsDegrees > 0.01 && ratioAsDegrees < 80) {
        verticesAreDeltaDegrees = true;
      }
    }
  }

  let coordMode = 'ENU-m';

  if (crs.isLocalCartesian) {
    // Undistorted local Cartesian scaling (e.g. State Plane US Survey Feet without WKT)
    coordMode = `Local-${crs.horizontalUnitLabel}/${crs.verticalUnitLabel}`;
    const hScale = crs.horizontalUnitToMeters;
    const vScale = crs.verticalUnitToMeters;
    for (let i = 0; i < vertexCount; i++) {
      const east = (positions[i * 3] - subX) * hScale;
      const north = (positions[i * 3 + 1] - subY) * hScale;
      const up = (positions[i * 3 + 2] - subZ) * vScale;
      outPositions[i * 3] = east;
      outPositions[i * 3 + 1] = up;
      outPositions[i * 3 + 2] = -north;
    }
  } else if (verticesAreDeltaDegrees) {
    coordMode = `WGS84-Δdeg/${crs.verticalUnitLabel}`;
    const centerLocal = wgs84ToLocalEnu(nodeCenterWgs84, worldOrigin);
    const eps = 1e-4;
    const dLonPt = wgs84ToLocalEnu(
      { lat: nodeCenterWgs84.lat, lon: nodeCenterWgs84.lon + eps, alt: nodeCenterWgs84.alt },
      worldOrigin,
    );
    const dLatPt = wgs84ToLocalEnu(
      { lat: nodeCenterWgs84.lat + eps, lon: nodeCenterWgs84.lon, alt: nodeCenterWgs84.alt },
      worldOrigin,
    );
    const dAltPt = wgs84ToLocalEnu(
      { lat: nodeCenterWgs84.lat, lon: nodeCenterWgs84.lon, alt: nodeCenterWgs84.alt + 1.0 },
      worldOrigin,
    );

    const ex_dlon = (dLonPt.x - centerLocal.x) / eps;
    const ey_dlon = (dLonPt.y - centerLocal.y) / eps;
    const ez_dlon = (dLonPt.z - centerLocal.z) / eps;

    const ex_dlat = (dLatPt.x - centerLocal.x) / eps;
    const ey_dlat = (dLatPt.y - centerLocal.y) / eps;
    const ez_dlat = (dLatPt.z - centerLocal.z) / eps;

    const ex_dalt = dAltPt.x - centerLocal.x;
    const ey_dalt = dAltPt.y - centerLocal.y;
    const ez_dalt = dAltPt.z - centerLocal.z;

    for (let i = 0; i < vertexCount; i++) {
      const dLon = positions[i * 3] - subX;
      const dLat = positions[i * 3 + 1] - subY;
      const dAlt = (positions[i * 3 + 2] - subZ) * crs.verticalUnitToMeters;
      outPositions[i * 3] = dLon * ex_dlon + dLat * ex_dlat + dAlt * ex_dalt;
      outPositions[i * 3 + 1] = dLon * ey_dlon + dLat * ey_dlat + dAlt * ey_dalt;
      outPositions[i * 3 + 2] = dLon * ez_dlon + dLat * ez_dlat + dAlt * ez_dalt;
    }
  } else if (!crs.isGeographic) {
    // Projected CRS resolved by proj4 (UTM, Web Mercator, State Plane US Survey Feet with WKT)
    coordMode = `Proj4-${crs.horizontalUnitLabel}/${crs.verticalUnitLabel}`;
    const centerLocal = wgs84ToLocalEnu(nodeCenterWgs84, worldOrigin);
    const step = 10.0;
    const dxGeo = crs.toWgs84(rawNodeCenter[0] + step, rawNodeCenter[1], rawNodeCenter[2]);
    const dyGeo = crs.toWgs84(rawNodeCenter[0], rawNodeCenter[1] + step, rawNodeCenter[2]);
    const dxLocal = wgs84ToLocalEnu(dxGeo, worldOrigin);
    const dyLocal = wgs84ToLocalEnu(dyGeo, worldOrigin);

    const jxx = (dxLocal.x - centerLocal.x) / step;
    const jxy = (dxLocal.y - centerLocal.y) / step;
    const jxz = (dxLocal.z - centerLocal.z) / step;

    const jyx = (dyLocal.x - centerLocal.x) / step;
    const jyy = (dyLocal.y - centerLocal.y) / step;
    const jyz = (dyLocal.z - centerLocal.z) / step;

    const zScale = crs.verticalUnitToMeters;

    for (let i = 0; i < vertexCount; i++) {
      const vx = positions[i * 3] - subX;
      const vy = positions[i * 3 + 1] - subY;
      const vz = (positions[i * 3 + 2] - subZ) * zScale;
      outPositions[i * 3] = vx * jxx + vy * jyx;
      outPositions[i * 3 + 1] = vx * jxy + vy * jyy + vz;
      outPositions[i * 3 + 2] = vx * jxz + vy * jyz;
    }
  } else {
    // Geographic CRS where vertices are already local ENU meters
    coordMode = `ENU-m/${crs.verticalUnitLabel}`;
    const zScale = crs.verticalUnitToMeters;
    for (let i = 0; i < vertexCount; i++) {
      const east = positions[i * 3] - subX;
      const north = positions[i * 3 + 1] - subY;
      const up = (positions[i * 3 + 2] - subZ) * zScale;
      outPositions[i * 3] = east;
      outPositions[i * 3 + 1] = up;
      outPositions[i * 3 + 2] = -north;
    }
  }

  // Outlier vertex guard: collapse any corrupted spike vertices (> 25x node radius) to prevent streaking polygons
  const maxAllowed = Math.max(nodeRadiusMeters * 25, 25000);
  for (let i = 0; i < vertexCount; i++) {
    const x = outPositions[i * 3];
    const y = outPositions[i * 3 + 1];
    const z = outPositions[i * 3 + 2];
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(z) ||
      Math.abs(x) > maxAllowed ||
      Math.abs(y) > maxAllowed ||
      Math.abs(z) > maxAllowed
    ) {
      outPositions[i * 3] = 0;
      outPositions[i * 3 + 1] = 0;
      outPositions[i * 3 + 2] = 0;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(outPositions, 3));

  if (indices) {
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  }

  if (normals) {
    const outNormals = new Float32Array(vertexCount * 3);
    for (let i = 0; i < vertexCount; i++) {
      outNormals[i * 3] = normals[i * 3];
      outNormals[i * 3 + 1] = normals[i * 3 + 2];
      outNormals[i * 3 + 2] = -normals[i * 3 + 1];
    }
    geometry.setAttribute('normal', new THREE.BufferAttribute(outNormals, 3));
  } else {
    geometry.computeVertexNormals();
  }

  if (uvs) {
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }
  if (colors) {
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }

  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return { geometry, coordMode };
}

function createTextureFromBytes(rawBytes: Uint8Array): THREE.Texture | null {
  const bytes = maybeGunzip(rawBytes);
  let mime: string | null = null;
  if (
    bytes.length > 4 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    mime = 'image/png';
  } else if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    mime = 'image/jpeg';
  } else if (
    bytes.length > 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46
  ) {
    mime = 'image/webp';
  }
  if (!mime) return null;

  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: mime });
  const url = URL.createObjectURL(blob);
  const texture = new THREE.Texture();
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;

  const img = new Image();
  img.onload = () => {
    texture.image = img;
    texture.needsUpdate = true;
    URL.revokeObjectURL(url);
    window.dispatchEvent(new CustomEvent('terra:texture-loaded'));
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
  };
  img.src = url;
  return texture;
}

function isGlbBytes(rawBytes: Uint8Array): boolean {
  const bytes = maybeGunzip(rawBytes);
  return (
    bytes.length > 12 &&
    bytes[0] === 0x67 &&
    bytes[1] === 0x6c &&
    bytes[2] === 0x54 &&
    bytes[3] === 0x46
  );
}

async function parseGlbNode(rawBytes: Uint8Array): Promise<THREE.Group | null> {
  const bytes = maybeGunzip(rawBytes);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const loader = new GLTFLoader();
  return new Promise((resolve) => {
    loader.parse(
      copy.buffer,
      '',
      (gltf) => resolve(gltf.scene),
      () => resolve(null),
    );
  });
}

function extractRawNodeCenter(
  node: I3sNodeEntry,
  crs: CrsConverter,
): { raw: [number, number, number]; radiusMeters: number } | null {
  if (node.obb?.center && node.obb.center.length >= 3) {
    const [hx, hy, hz] = node.obb.halfSize ?? [10, 10, 10];
    return {
      raw: [node.obb.center[0], node.obb.center[1], node.obb.center[2]],
      radiusMeters: Math.max(1, Math.hypot(hx, hy, hz)),
    };
  }
  if (node.mbs && node.mbs.length >= 3) {
    const rawR = Math.max(1, node.mbs[3] ?? 10);
    return {
      raw: [node.mbs[0], node.mbs[1], node.mbs[2]],
      radiusMeters: crs.isGeographic ? rawR : rawR * crs.horizontalUnitToMeters,
    };
  }
  return null;
}

function getChildIds(node: I3sNodeEntry): string[] {
  if (!Array.isArray(node.children)) return [];
  const ids: string[] = [];
  for (const ch of node.children) {
    if (typeof ch === 'number' || typeof ch === 'string') {
      ids.push(String(ch));
    } else if (ch && typeof ch === 'object') {
      if (ch.id !== undefined) ids.push(String(ch.id));
      else if (ch.href) {
        const m = ch.href.match(/([^/]+)\/?$/);
        if (m) ids.push(m[1]);
      }
    }
  }
  return ids;
}

function hasGeometryRef(node: I3sNodeEntry): boolean {
  return Boolean(
    node.mesh?.geometry !== undefined || (node.geometryData && node.geometryData.length > 0),
  );
}

/**
 * Select the finest NON-OVERLAPPING LOD cut across the entire I3S tree so parent and child LOD
 * shells never overlap and Z-fight, and large datasets render uniformly without cropping regions.
 */
function selectNonOverlappingLodNodes(
  allNodes: I3sNodeEntry[],
  rootIdHint: string,
  maxRenderNodes = 260,
): I3sNodeEntry[] {
  const byId = new Map<string, I3sNodeEntry>();
  for (const n of allNodes) {
    byId.set(n.id, n);
  }

  const referencedAsChild = new Set<string>();
  for (const n of allNodes) {
    for (const cid of getChildIds(n)) {
      if (byId.has(cid)) referencedAsChild.add(cid);
    }
  }

  const root =
    byId.get(rootIdHint) ??
    allNodes.find((n) => !referencedAsChild.has(n.id)) ??
    allNodes[0];

  if (!root) return [];

  let frontier: I3sNodeEntry[] = [root];
  const visited = new Set<string>([root.id]);

  for (let depth = 0; depth < 14; depth++) {
    const nextFrontier: I3sNodeEntry[] = [];
    let expandedAny = false;

    for (const node of frontier) {
      const childIds = getChildIds(node).filter((cid) => byId.has(cid) && !visited.has(cid));
      if (childIds.length > 0) {
        for (const cid of childIds) {
          nextFrontier.push(byId.get(cid)!);
        }
        expandedAny = true;
      } else {
        nextFrontier.push(node);
      }
    }

    if (!expandedAny) break;

    const currentRenderableCount = frontier.filter(hasGeometryRef).length;
    if (nextFrontier.length > maxRenderNodes && currentRenderableCount > 0) {
      break;
    }

    for (const n of nextFrontier) visited.add(n.id);
    frontier = nextFrontier;
  }

  const renderable = frontier.filter(hasGeometryRef);
  if (renderable.length > 0) {
    return renderable.slice(0, maxRenderNodes);
  }

  const leaves = allNodes.filter((n) => {
    const validChildren = getChildIds(n).filter((cid) => byId.has(cid));
    return validChildren.length === 0 && hasGeometryRef(n);
  });
  return (leaves.length > 0 ? leaves : allNodes.filter(hasGeometryRef)).slice(0, maxRenderNodes);
}

/**
 * Parse an Esri Scene Layer Package (.slpk) archive (Pix4Dmapper, Pix4Dmatic, ArcGIS Pro, Drone2Map,
 * ContextCapture, RealityCapture) with full US Survey Feet State Plane WKT, WGS84, Draco, and I3S 1.6/1.7 support.
 */
export async function parseSlpkFile(
  fileName: string,
  fileBytes: Uint8Array,
  worldOrigin: GeoPoint | null,
): Promise<{ result: ParsedModelResult; suggestedOrigin: GeoPoint }> {
  const entries = await unzipAsync(fileBytes);
  const lookup = buildEntryLookup(entries);

  const layerBytes = findEntry(lookup, ['3dscenelayer.json', '3dscenelayer.json.gz']);
  if (!layerBytes) {
    throw new Error('Invalid .slpk package: missing 3dSceneLayer.json descriptor.');
  }

  const sceneLayer: I3sSceneLayerDoc = JSON.parse(decodeText(layerBytes));
  const crs = createI3sCrsConverter(sceneLayer.spatialReference);

  // Collect all nodes from I3S 1.7+ nodepages OR legacy I3S 1.0-1.6 3dNodeIndexDocument.json
  const allNodes: I3sNodeEntry[] = [];
  const nodePageKeys = Array.from(lookup.keys())
    .filter((k) => k.startsWith('nodepages/') && (k.endsWith('.json') || k.endsWith('.json.gz')))
    .sort((a, b) => {
      const na = parseInt(a.match(/(\d+)/)?.[1] ?? '0', 10);
      const nb = parseInt(b.match(/(\d+)/)?.[1] ?? '0', 10);
      return na - nb;
    });

  const nodeFormat = nodePageKeys.length > 0 ? 'nodepages' : 'nodeIndexDocs';

  if (nodePageKeys.length > 0) {
    const nodesPerPage = sceneLayer.nodePages?.nodesPerPage ?? 64;
    for (let pIdx = 0; pIdx < nodePageKeys.length; pIdx++) {
      const key = nodePageKeys[pIdx];
      const raw = lookup.get(key);
      if (!raw) continue;
      try {
        const page = JSON.parse(decodeText(raw)) as { nodes?: I3sNodeEntry[] };
        if (Array.isArray(page.nodes)) {
          page.nodes.forEach((n, localIdx) => {
            const nodeId = String(n.index ?? n.id ?? pIdx * nodesPerPage + localIdx);
            allNodes.push({ ...n, id: nodeId });
          });
        }
      } catch {
        // Skip malformed page
      }
    }
  } else {
    const nodeDocKeys = Array.from(lookup.keys()).filter((k) =>
      k.includes('3dnodeindexdocument.json'),
    );
    for (const key of nodeDocKeys) {
      const raw = lookup.get(key);
      if (!raw) continue;
      try {
        const doc = JSON.parse(decodeText(raw)) as I3sNodeEntry;
        const match = key.match(/nodes\/([^/]+)\//i);
        doc.id = doc.id ?? (match ? match[1] : String(allNodes.length));
        allNodes.push(doc);
      } catch {
        // Skip malformed node
      }
    }
  }

  // Compute raw center bounds (needed for Local Cartesian State Plane fallback when WKT is missing)
  let rawMinX = Infinity;
  let rawMaxX = -Infinity;
  let rawMinY = Infinity;
  let rawMaxY = -Infinity;
  let rawMinZ = Infinity;
  let rawMaxZ = -Infinity;
  const bounds: GeoBounds = createEmptyBounds();

  for (const node of allNodes) {
    const centerInfo = extractRawNodeCenter(node, crs);
    if (!centerInfo) continue;
    const [rx, ry, rz] = centerInfo.raw;
    if (rx < rawMinX) rawMinX = rx;
    if (rx > rawMaxX) rawMaxX = rx;
    if (ry < rawMinY) rawMinY = ry;
    if (ry > rawMaxY) rawMaxY = ry;
    if (rz < rawMinZ) rawMinZ = rz;
    if (rz > rawMaxZ) rawMaxZ = rz;
    if (!crs.isLocalCartesian) {
      expandBounds(bounds, crs.toWgs84(rx, ry, rz));
    }
  }

  const rawProjectCenter: [number, number, number] = Number.isFinite(rawMinX)
    ? [(rawMinX + rawMaxX) / 2, (rawMinY + rawMaxY) / 2, (rawMinZ + rawMaxZ) / 2]
    : [0, 0, 0];

  if (
    !crs.isLocalCartesian &&
    !Number.isFinite(bounds.minLat) &&
    sceneLayer.store?.extent &&
    sceneLayer.store.extent.length >= 4
  ) {
    const ext = sceneLayer.store.extent;
    expandBounds(bounds, crs.toWgs84(ext[0], ext[1], ext[4] ?? 0));
    expandBounds(bounds, crs.toWgs84(ext[2], ext[3], ext[5] ?? 0));
  }

  const fallbackOrigin: GeoPoint = worldOrigin ?? { lat: 39.6654, lon: -105.2057, alt: 1842 };
  if (crs.isLocalCartesian) {
    const baseAlt = Number.isFinite(rawProjectCenter[2])
      ? rawProjectCenter[2] * crs.verticalUnitToMeters
      : fallbackOrigin.alt;
    const anchor: GeoPoint = { lat: fallbackOrigin.lat, lon: fallbackOrigin.lon, alt: baseAlt };
    expandBounds(bounds, anchor);
    if (Number.isFinite(rawMinX)) {
      expandBounds(
        bounds,
        localEnuToWgs84(
          {
            x: (rawMinX - rawProjectCenter[0]) * crs.horizontalUnitToMeters,
            y: (rawMinZ - rawProjectCenter[2]) * crs.verticalUnitToMeters,
            z: -(rawMinY - rawProjectCenter[1]) * crs.horizontalUnitToMeters,
          },
          anchor,
        ),
      );
      expandBounds(
        bounds,
        localEnuToWgs84(
          {
            x: (rawMaxX - rawProjectCenter[0]) * crs.horizontalUnitToMeters,
            y: (rawMaxZ - rawProjectCenter[2]) * crs.verticalUnitToMeters,
            z: -(rawMaxY - rawProjectCenter[1]) * crs.horizontalUnitToMeters,
          },
          anchor,
        ),
      );
    }
  } else if (!Number.isFinite(bounds.minLat)) {
    expandBounds(bounds, fallbackOrigin);
  }

  const modelOrigin = boundsCenter(bounds);
  const activeOrigin = worldOrigin && !crs.isLocalCartesian ? worldOrigin : modelOrigin;

  const rootHint = String(sceneLayer.nodePages?.rootIndex ?? 'root');
  const selectedNodes = selectNonOverlappingLodNodes(allNodes, rootHint, 260);

  const rootGroup = new THREE.Group();
  rootGroup.name = sceneLayer.alias || sceneLayer.name || fileName;

  let meshCount = 0;
  let triangleCount = 0;
  let vertexCount = 0;
  let textured = false;
  let dracoDecodedCount = 0;
  let uncompressedDecodedCount = 0;
  let fallbackObbCount = 0;
  let detectedCoordMode = 'unknown';
  let detectedHeaderOffset: number | undefined;

  for (const node of selectedNodes) {
    const centerInfo = extractRawNodeCenter(node, crs);
    const rawCenter: [number, number, number] = centerInfo?.raw ?? rawProjectCenter;
    const nodeRadiusMeters = centerInfo?.radiusMeters ?? 25;

    let nodeCenterWgs84: GeoPoint;
    let localPos: { x: number; y: number; z: number };

    if (crs.isLocalCartesian) {
      localPos = {
        x: (rawCenter[0] - rawProjectCenter[0]) * crs.horizontalUnitToMeters,
        y: (rawCenter[2] - rawProjectCenter[2]) * crs.verticalUnitToMeters,
        z: -(rawCenter[1] - rawProjectCenter[1]) * crs.horizontalUnitToMeters,
      };
      nodeCenterWgs84 = localEnuToWgs84(localPos, activeOrigin);
    } else {
      nodeCenterWgs84 = crs.toWgs84(rawCenter[0], rawCenter[1], rawCenter[2]);
      localPos = wgs84ToLocalEnu(nodeCenterWgs84, activeOrigin);
    }

    const geomResId = String(node.mesh?.geometry?.resource ?? node.id);
    const texResId = String(node.mesh?.material?.resource ?? node.id);
    const geomDefIdx = node.mesh?.geometry?.definition ?? 0;
    const matDefIdx = node.mesh?.material?.definition ?? 0;

    const geomDef = sceneLayer.geometryDefinitions?.[geomDefIdx];
    const buffers = geomDef?.geometryBuffers ?? [];

    let builtNodeObject: THREE.Object3D | null = null;
    let decodedMesh: RawDecodedMesh | null = null;

    const bufferOrder: { idx: number; def: I3sGeometryBufferDef | undefined }[] = [];
    buffers.forEach((def, idx) => {
      if (!def.compressedAttributes) bufferOrder.push({ idx, def });
    });
    buffers.forEach((def, idx) => {
      if (def.compressedAttributes) bufferOrder.push({ idx, def });
    });
    if (bufferOrder.length === 0) {
      bufferOrder.push({ idx: 0, def: undefined }, { idx: 1, def: undefined });
    }

    for (const { idx: bufIdx, def: bufDef } of bufferOrder) {
      const candidates: string[] = [];
      if (bufIdx === 0 && node.geometryData && node.geometryData.length > 0) {
        for (const gd of node.geometryData) {
          candidates.push(`nodes/${node.id}/${gd.href}`);
          candidates.push(gd.href);
        }
      }
      candidates.push(
        `nodes/${geomResId}/geometries/${bufIdx}.bin`,
        `nodes/${geomResId}/geometries/${bufIdx}`,
        `nodes/${geomResId}/geometries/${bufIdx}.glb`,
        `nodes/${node.id}/geometries/${bufIdx}.bin`,
        `nodes/${node.id}/geometries/${bufIdx}`,
      );

      const rawGeomBytes = findEntry(lookup, candidates);
      if (!rawGeomBytes) continue;

      const unpacked = maybeGunzip(rawGeomBytes);

      if (isGlbBytes(unpacked)) {
        const glbScene = await parseGlbNode(unpacked);
        if (glbScene) {
          glbScene.position.set(localPos.x, localPos.y, localPos.z);
          glbScene.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              const m = child as THREE.Mesh;
              meshCount++;
              const posAttr = m.geometry.getAttribute('position');
              if (posAttr) {
                vertexCount += posAttr.count;
                triangleCount += m.geometry.index
                  ? Math.floor(m.geometry.index.count / 3)
                  : Math.floor(posAttr.count / 3);
              }
            }
          });
          builtNodeObject = glbScene;
          break;
        }
      } else if (isDracoCompressed(unpacked)) {
        const dracoRes = await decodeI3sDracoMesh(unpacked);
        if (dracoRes) {
          decodedMesh = {
            ...dracoRes,
            isFromDraco: true,
          };
          dracoDecodedCount++;
          break;
        }
      } else {
        const parsed = parseUncompressedI3sBinary(unpacked, bufDef, sceneLayer);
        if (parsed) {
          decodedMesh = parsed;
          uncompressedDecodedCount++;
          if (parsed.headerOffsetUsed !== undefined) {
            detectedHeaderOffset = parsed.headerOffsetUsed;
          }
          break;
        }
      }
    }

    if (!builtNodeObject && decodedMesh) {
      const { geometry, coordMode } = buildGeoreferencedBufferGeometry(
        decodedMesh,
        rawCenter,
        nodeCenterWgs84,
        nodeRadiusMeters,
        crs,
        activeOrigin,
      );
      detectedCoordMode = coordMode;

      const texCandidates: string[] = [];
      if (node.textureData && node.textureData.length > 0) {
        for (const td of node.textureData) {
          texCandidates.push(`nodes/${node.id}/${td.href}`);
        }
      }
      const matDef = sceneLayer.materialDefinitions?.[matDefIdx];
      const texSetId = matDef?.pbrMetallicRoughness?.baseColorTexture?.textureSetDefinitionId ?? 0;
      const texFormats = sceneLayer.textureSetDefinitions?.[texSetId]?.formats ?? [];
      for (const fmt of texFormats) {
        if (/jpg|jpeg|png|webp/i.test(fmt.format)) {
          texCandidates.push(
            `nodes/${texResId}/textures/${fmt.name}.${fmt.format}`,
            `nodes/${texResId}/textures/${fmt.name}`,
          );
        }
      }
      texCandidates.push(
        `nodes/${texResId}/textures/0_0.jpg`,
        `nodes/${texResId}/textures/0_0.png`,
        `nodes/${texResId}/textures/0_0`,
        `nodes/${texResId}/textures/0_1.jpg`,
        `nodes/${texResId}/textures/0_1.png`,
        `nodes/${texResId}/textures/0_1`,
        `nodes/${texResId}/textures/0.jpg`,
        `nodes/${texResId}/textures/0.png`,
        `nodes/${texResId}/textures/0`,
      );

      let texture: THREE.Texture | null = null;
      for (const cand of texCandidates) {
        const tb = findEntry(lookup, [cand]);
        if (!tb) continue;
        const tex = createTextureFromBytes(tb);
        if (tex) {
          texture = tex;
          textured = true;
          break;
        }
      }

      const baseColor = matDef?.pbrMetallicRoughness?.baseColorFactor;
      const hasVertexColors = Boolean(geometry.getAttribute('color'));

      const material = new THREE.MeshStandardMaterial({
        color: baseColor
          ? new THREE.Color(baseColor[0], baseColor[1], baseColor[2])
          : new THREE.Color(texture || hasVertexColors ? 0xffffff : 0xcbd5e1),
        map: texture ?? null,
        vertexColors: hasVertexColors && !texture,
        roughness: matDef?.pbrMetallicRoughness?.roughnessFactor ?? 0.78,
        metalness: matDef?.pbrMetallicRoughness?.metallicFactor ?? 0.06,
        side: matDef?.doubleSided === false ? THREE.FrontSide : THREE.DoubleSide,
      });

      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(localPos.x, localPos.y, localPos.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.layerName = sceneLayer.alias || sceneLayer.name || fileName;
      mesh.userData.nodeId = node.id;

      vertexCount += decodedMesh.vertexCount;
      triangleCount += decodedMesh.indices
        ? Math.floor(decodedMesh.indices.length / 3)
        : Math.floor(decodedMesh.vertexCount / 3);
      meshCount++;
      builtNodeObject = mesh;
    }

    if (!builtNodeObject && (node.obb || node.mbs)) {
      fallbackObbCount++;
      let geom: THREE.BufferGeometry;
      if (node.obb) {
        const [hx, hy, hz] = node.obb.halfSize;
        geom = new THREE.BoxGeometry(Math.max(hx * 2, 1), Math.max(hz * 2, 1), Math.max(hy * 2, 1));
      } else {
        const r = Math.max(nodeRadiusMeters, 1);
        geom = new THREE.BoxGeometry(r * 1.4, r, r * 1.4);
      }
      const mat = new THREE.MeshStandardMaterial({
        color: 0x64748b,
        roughness: 0.65,
        metalness: 0.15,
        transparent: true,
        opacity: 0.65,
      });
      const proxyMesh = new THREE.Mesh(geom, mat);
      proxyMesh.position.set(localPos.x, localPos.y, localPos.z);
      if (node.obb?.quaternion && node.obb.quaternion.length === 4) {
        const [qx, qy, qz, qw] = node.obb.quaternion;
        proxyMesh.quaternion.set(qx, qz, -qy, qw);
      }
      proxyMesh.userData.layerName = sceneLayer.alias || sceneLayer.name || fileName;
      meshCount++;
      vertexCount += geom.getAttribute('position').count;
      triangleCount += 12;
      builtNodeObject = proxyMesh;
    }

    if (builtNodeObject) {
      rootGroup.add(builtNodeObject);
    }
  }

  const noteParts: string[] = [];
  if (crs.isLocalCartesian) {
    noteParts.push(
      `Projected WKID:${crs.info.wkid} has no embedded WKT; scaled cleanly in local ${crs.horizontalUnitLabel} → meters. Set World Origin in Geolocation tab to align with KML.`,
    );
  }
  if (dracoDecodedCount > 0) {
    noteParts.push(`Decoded ${dracoDecodedCount} Draco tile(s).`);
  }
  if (fallbackObbCount > 0) {
    noteParts.push(`${fallbackObbCount} tile(s) rendered as georeferenced bounds.`);
  }

  const encParts: string[] = [];
  if (dracoDecodedCount > 0) encParts.push(`draco:${dracoDecodedCount}`);
  if (uncompressedDecodedCount > 0) {
    encParts.push(`bin:${uncompressedDecodedCount}(off=${detectedHeaderOffset ?? '?'})`);
  }
  if (fallbackObbCount > 0) encParts.push(`obb:${fallbackObbCount}`);

  const diagnostics = [
    `I3S ${sceneLayer.layerType ?? 'unknown'}`,
    `WKID:${crs.info.wkid}`,
    `VCS:${crs.info.vcsWkid ?? 'none'}`,
    `WKT:${sceneLayer.spatialReference?.wkt ? (crs.proj4Resolved ? 'proj4-ok' : 'proj4-fallback') : 'none'}`,
    `Units:${crs.horizontalUnitLabel}/${crs.verticalUnitLabel}`,
    `Nodes:${selectedNodes.length}/${allNodes.length}(${nodeFormat})`,
    `Enc:${encParts.join(',') || 'none'}`,
    `Mode:${detectedCoordMode}`,
  ].join(' | ');

  const meta: ModelLayerMeta = {
    id: `model-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: sceneLayer.alias || sceneLayer.name || fileName.replace(/\.slpk$/i, ''),
    format: 'slpk',
    visible: true,
    opacity: 1,
    verticalOffset: 0,
    wireframe: false,
    origin: modelOrigin,
    spatialReference: crs.info,
    bounds,
    stats: {
      nodeCount: selectedNodes.length,
      meshCount,
      triangleCount,
      vertexCount,
      fileSizeBytes: fileBytes.byteLength,
      textured,
    },
    notes: noteParts.length > 0 ? noteParts.join(' ') : undefined,
    diagnostics,
  };

  return {
    result: { meta, group: rootGroup },
    suggestedOrigin: activeOrigin,
  };
}
