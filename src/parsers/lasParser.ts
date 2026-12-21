import * as THREE from 'three';
import type { GeoPoint, ModelLayerMeta } from '../types/geospatial';
import {
  US_SURVEY_FOOT_TO_METERS,
  createEmptyBounds,
  createI3sCrsConverter,
  expandBounds,
  getSpatialReferenceInfo,
  localEnuToWgs84,
  wgs84ToLocalEnu,
} from '../geospatial/geoMath';
import type { ParsedModelResult } from './slpkParser';

/** Cap rendered points so huge multi-million-point LAS files remain fast and responsive in WebGL */
const MAX_RENDERED_LAS_POINTS = 1_500_000;

/** Default screen-space point diameter in pixels */
export const DEFAULT_POINT_CLOUD_SIZE = 3.0;

export function isLasFileName(fileName: string): boolean {
  return /\.las$/i.test(fileName);
}

let cachedDiscTexture: THREE.CanvasTexture | null = null;

/**
 * Create a shared antialiased circular sprite texture so WebGL point cloud splats
 * render as crisp round dots instead of hard square pixels.
 */
export function getPointCloudDiscTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  if (cachedDiscTexture) return cachedDiscTexture;

  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const r = size * 0.5;
  const grad = ctx.createRadialGradient(r, r, r * 0.55, r, r, r * 0.96);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.82, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');

  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(r, r, r * 0.96, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.userData.__sharedTexture = true;
  tex.needsUpdate = true;
  cachedDiscTexture = tex;
  return tex;
}

const ELEVATION_COLOR_STOPS: { t: number; rgb: [number, number, number] }[] = [
  { t: 0.0, rgb: [0.15, 0.44, 0.68] }, // Low valley deep cerulean
  { t: 0.22, rgb: [0.22, 0.66, 0.52] }, // Lowland emerald-teal
  { t: 0.45, rgb: [0.58, 0.76, 0.34] }, // Mid-slope olive-chartreuse
  { t: 0.68, rgb: [0.89, 0.68, 0.26] }, // Upland warm amber
  { t: 0.86, rgb: [0.84, 0.41, 0.27] }, // Ridge terracotta
  { t: 1.0, rgb: [0.95, 0.96, 0.98] }, // Peak crisp white
];

function sampleElevationRamp(t: number): [number, number, number] {
  const clamped = Math.max(0, Math.min(1, t));
  for (let i = 0; i < ELEVATION_COLOR_STOPS.length - 1; i++) {
    const a = ELEVATION_COLOR_STOPS[i];
    const b = ELEVATION_COLOR_STOPS[i + 1];
    if (clamped >= a.t && clamped <= b.t) {
      const f = (clamped - a.t) / Math.max(1e-6, b.t - a.t);
      return [
        a.rgb[0] + (b.rgb[0] - a.rgb[0]) * f,
        a.rgb[1] + (b.rgb[1] - a.rgb[1]) * f,
        a.rgb[2] + (b.rgb[2] - a.rgb[2]) * f,
      ];
    }
  }
  const last = ELEVATION_COLOR_STOPS[ELEVATION_COLOR_STOPS.length - 1].rgb;
  return [last[0], last[1], last[2]];
}

function readAsciiString(bytes: Uint8Array, offset: number, length: number): string {
  const end = Math.min(bytes.byteLength, offset + length);
  let out = '';
  for (let i = offset; i < end; i++) {
    const c = bytes[i];
    if (c === 0) break;
    out += String.fromCharCode(c);
  }
  return out.trim();
}

function linearUnitCodeToMeters(code: number | undefined): { scale: number; label: string } | null {
  if (code === 9001) return { scale: 1.0, label: 'm' };
  if (code === 9002) return { scale: 0.3048, label: 'ft' };
  if (code === 9003) return { scale: US_SURVEY_FOOT_TO_METERS, label: 'ftUS' };
  return null;
}

interface LasCrsMetadata {
  wkt?: string;
  projectedWkid?: number;
  geographicWkid?: number;
  verticalWkid?: number;
  projLinearUnitCode?: number;
  verticalUnitCode?: number;
}

function parseGeoKeyDirectory(view: DataView, byteOffset: number, byteLength: number, meta: LasCrsMetadata): void {
  if (byteLength < 8 || byteOffset + 8 > view.byteLength) return;
  const numberOfKeys = view.getUint16(byteOffset + 6, true);
  const maxKeys = Math.min(numberOfKeys, Math.floor((byteLength - 8) / 8));
  for (let k = 0; k < maxKeys; k++) {
    const pos = byteOffset + 8 + k * 8;
    if (pos + 8 > view.byteLength) break;
    const keyId = view.getUint16(pos, true);
    const tiffTagLocation = view.getUint16(pos + 2, true);
    const valueOffset = view.getUint16(pos + 6, true);
    // Inline SHORT geoKeys have tiffTagLocation === 0
    if (tiffTagLocation !== 0) continue;
    if (keyId === 3072 && valueOffset > 0 && valueOffset !== 32767) {
      meta.projectedWkid = valueOffset;
    } else if (keyId === 2048 && valueOffset > 0 && valueOffset !== 32767) {
      meta.geographicWkid = valueOffset;
    } else if (keyId === 4096 && valueOffset > 0 && valueOffset !== 32767) {
      meta.verticalWkid = valueOffset;
    } else if (keyId === 3076 && valueOffset > 0) {
      meta.projLinearUnitCode = valueOffset;
    } else if (keyId === 4099 && valueOffset > 0) {
      meta.verticalUnitCode = valueOffset;
    }
  }
}

function getRgbOffsetForPointFormat(format: number, recordLength: number): number | null {
  let offset: number | null = null;
  if (format === 2) offset = 20;
  else if (format === 3 || format === 5) offset = 28;
  else if (format === 7 || format === 8 || format === 10) offset = 30;
  if (offset !== null && offset + 6 <= recordLength) {
    return offset;
  }
  return null;
}

/**
 * Parse a binary ASPRS LAS (1.0 – 1.4) point cloud file into a georeferenced Three.js Points layer.
 * Supports Point Data Record Formats 0–10, RGB colors (8-bit or 16-bit auto-detected),
 * intensity-shaded elevation ramp fallback, GeoTIFF GeoKey & OGC WKT VLR/EVLR CRS projection,
 * optional companion .prj WKT, and deterministic uniform striding for huge multi-million-point files.
 */
export async function parseLasPointCloudFile(
  fileName: string,
  bytes: Uint8Array,
  existingWorldOrigin: GeoPoint | null,
  prjText?: string,
): Promise<{ result: ParsedModelResult; suggestedOrigin: GeoPoint }> {
  if (bytes.byteLength < 227) {
    throw new Error('File is too small to be a valid ASPRS LAS point cloud.');
  }

  // Validate "LASF" 4-byte file signature
  if (
    bytes[0] !== 0x4c ||
    bytes[1] !== 0x41 ||
    bytes[2] !== 0x53 ||
    bytes[3] !== 0x46
  ) {
    throw new Error('Invalid LAS header signature (expected "LASF").');
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  const versionMajor = view.getUint8(24);
  const versionMinor = view.getUint8(25);
  const headerSize = view.getUint16(94, true);
  const offsetToPointData = view.getUint32(96, true);
  const numVLRs = view.getUint32(100, true);
  const rawPointFormat = view.getUint8(104);

  // LASzip (.laz) sets the high bit (0x80) on the Point Data Record Format ID
  if ((rawPointFormat & 0x80) !== 0) {
    throw new Error(
      'This file uses LAZ (LASzip) compression. Please decompress it to an uncompressed .las file before importing.',
    );
  }

  const pointFormat = rawPointFormat & 0x3f;
  const pointRecordLength = view.getUint16(105, true);
  if (pointRecordLength < 20) {
    throw new Error(`Invalid LAS point record length (${pointRecordLength} bytes).`);
  }

  const legacyPointCount = view.getUint32(107, true);
  let totalPointCount = legacyPointCount;
  let evlrOffset = 0;
  let numEVLRs = 0;

  if (versionMajor === 1 && versionMinor >= 4 && headerSize >= 375 && bytes.byteLength >= 375) {
    evlrOffset = Number(view.getBigUint64(235, true));
    numEVLRs = view.getUint32(243, true);
    const extCount = Number(view.getBigUint64(247, true));
    if (extCount > 0) {
      totalPointCount = extCount;
    }
  }

  const scaleX = view.getFloat64(131, true);
  const scaleY = view.getFloat64(139, true);
  const scaleZ = view.getFloat64(147, true);
  const offsetX = view.getFloat64(155, true);
  const offsetY = view.getFloat64(163, true);
  const offsetZ = view.getFloat64(171, true);

  const headerMaxX = view.getFloat64(179, true);
  const headerMinX = view.getFloat64(187, true);
  const headerMaxY = view.getFloat64(195, true);
  const headerMinY = view.getFloat64(203, true);
  const headerMaxZ = view.getFloat64(211, true);
  const headerMinZ = view.getFloat64(219, true);

  if (offsetToPointData >= bytes.byteLength) {
    throw new Error('LAS point data offset exceeds file size.');
  }

  const availablePoints = Math.floor((bytes.byteLength - offsetToPointData) / pointRecordLength);
  const actualTotalPoints = Math.min(totalPointCount || availablePoints, availablePoints);
  if (actualTotalPoints <= 0) {
    throw new Error('LAS file contains zero point records.');
  }

  // Parse VLRs for embedded CRS (OGC WKT / GeoKeyDirectoryTag)
  const crsMeta: LasCrsMetadata = {};
  if (prjText && prjText.trim().length > 12) {
    crsMeta.wkt = prjText.trim();
  }

  let vlrCursor = headerSize;
  for (let i = 0; i < numVLRs && vlrCursor + 54 <= offsetToPointData && vlrCursor + 54 <= bytes.byteLength; i++) {
    const userId = readAsciiString(bytes, vlrCursor + 2, 16);
    const recordId = view.getUint16(vlrCursor + 18, true);
    const recordLen = view.getUint16(vlrCursor + 20, true);
    const payloadStart = vlrCursor + 54;
    const payloadEnd = payloadStart + recordLen;
    if (payloadEnd > bytes.byteLength) break;

    if (userId === 'LASF_Projection') {
      if (recordId === 2112 && recordLen > 12) {
        const wkt = readAsciiString(bytes, payloadStart, recordLen);
        if (wkt.length > 12) crsMeta.wkt = wkt;
      } else if (recordId === 34735) {
        parseGeoKeyDirectory(view, payloadStart, recordLen, crsMeta);
      }
    }
    vlrCursor = payloadEnd;
  }

  // Parse LAS 1.4 EVLRs if present (may contain OGC WKT)
  if (numEVLRs > 0 && evlrOffset > 0 && evlrOffset + 60 <= bytes.byteLength) {
    let evlrCursor = evlrOffset;
    for (let i = 0; i < numEVLRs && evlrCursor + 60 <= bytes.byteLength; i++) {
      const userId = readAsciiString(bytes, evlrCursor + 2, 16);
      const recordId = view.getUint16(evlrCursor + 18, true);
      const recordLen = Number(view.getBigUint64(evlrCursor + 20, true));
      const payloadStart = evlrCursor + 60;
      const payloadEnd = payloadStart + recordLen;
      if (payloadEnd > bytes.byteLength || recordLen < 0) break;

      if (userId === 'LASF_Projection' && recordId === 2112 && recordLen > 12 && !crsMeta.wkt) {
        const wkt = readAsciiString(bytes, payloadStart, Math.min(recordLen, 65536));
        if (wkt.length > 12) crsMeta.wkt = wkt;
      }
      evlrCursor = payloadEnd;
    }
  }

  // Determine uniform stride if cloud exceeds WebGL point cap
  const stride = Math.max(1, Math.ceil(actualTotalPoints / MAX_RENDERED_LAS_POINTS));
  const outCount = Math.ceil(actualTotalPoints / stride);
  const rgbOffset = getRgbOffsetForPointFormat(pointFormat, pointRecordLength);

  // Pass 1: Sample raw bounds, RGB presence/bit-depth, and intensity range
  let minRawX = Infinity;
  let maxRawX = -Infinity;
  let minRawY = Infinity;
  let maxRawY = -Infinity;
  let minRawZ = Infinity;
  let maxRawZ = -Infinity;

  let maxRgbVal = 0;
  let minIntensity = 65535;
  let maxIntensity = 0;

  const sampleStep = Math.max(1, Math.floor(outCount / 8000));
  for (let i = 0; i < outCount; i += sampleStep) {
    const ptIdx = i * stride;
    const base = offsetToPointData + ptIdx * pointRecordLength;
    const x = view.getInt32(base, true) * scaleX + offsetX;
    const y = view.getInt32(base + 4, true) * scaleY + offsetY;
    const z = view.getInt32(base + 8, true) * scaleZ + offsetZ;
    if (x < minRawX) minRawX = x;
    if (x > maxRawX) maxRawX = x;
    if (y < minRawY) minRawY = y;
    if (y > maxRawY) maxRawY = y;
    if (z < minRawZ) minRawZ = z;
    if (z > maxRawZ) maxRawZ = z;

    const intensity = view.getUint16(base + 12, true);
    if (intensity < minIntensity) minIntensity = intensity;
    if (intensity > maxIntensity) maxIntensity = intensity;

    if (rgbOffset !== null) {
      const r = view.getUint16(base + rgbOffset, true);
      const g = view.getUint16(base + rgbOffset + 2, true);
      const b = view.getUint16(base + rgbOffset + 4, true);
      if (r > maxRgbVal) maxRgbVal = r;
      if (g > maxRgbVal) maxRgbVal = g;
      if (b > maxRgbVal) maxRgbVal = b;
    }
  }

  // Prefer valid header bounds if they enclose the sampled points
  if (
    Number.isFinite(headerMinX) &&
    Number.isFinite(headerMaxX) &&
    headerMaxX >= headerMinX &&
    Math.abs(headerMaxX - headerMinX) < 1e9 &&
    headerMinX <= maxRawX &&
    headerMaxX >= minRawX
  ) {
    minRawX = Math.min(minRawX, headerMinX);
    maxRawX = Math.max(maxRawX, headerMaxX);
  }
  if (
    Number.isFinite(headerMinY) &&
    Number.isFinite(headerMaxY) &&
    headerMaxY >= headerMinY &&
    Math.abs(headerMaxY - headerMinY) < 1e9 &&
    headerMinY <= maxRawY &&
    headerMaxY >= minRawY
  ) {
    minRawY = Math.min(minRawY, headerMinY);
    maxRawY = Math.max(maxRawY, headerMaxY);
  }
  if (
    Number.isFinite(headerMinZ) &&
    Number.isFinite(headerMaxZ) &&
    headerMaxZ >= headerMinZ &&
    Math.abs(headerMaxZ - headerMinZ) < 1e8
  ) {
    minRawZ = Math.min(minRawZ, headerMinZ);
    maxRawZ = Math.max(maxRawZ, headerMaxZ);
  }

  const hasRgb = rgbOffset !== null && maxRgbVal > 0;
  const rgbDivisor = maxRgbVal > 255 ? 65535 : 255;
  const hasIntensityVariation = maxIntensity > minIntensity;
  const intensitySpan = Math.max(1, maxIntensity - minIntensity);

  // Resolve CRS
  const looksGeographic =
    !crsMeta.projectedWkid &&
    !crsMeta.wkt &&
    minRawX >= -180 &&
    maxRawX <= 180 &&
    minRawY >= -90 &&
    maxRawY <= 90 &&
    (Math.abs(minRawX) > 0.001 || Math.abs(minRawY) > 0.001);

  const hasExplicitCrs = Boolean(
    crsMeta.wkt || crsMeta.projectedWkid || crsMeta.geographicWkid || looksGeographic,
  );

  const resolvedWkid =
    crsMeta.projectedWkid ?? crsMeta.geographicWkid ?? (looksGeographic ? 4326 : undefined);
  const crs = hasExplicitCrs
    ? createI3sCrsConverter({
        wkid: resolvedWkid,
        vcsWkid: crsMeta.verticalWkid,
        wkt: crsMeta.wkt,
      })
    : null;

  const explicitVertUnit = linearUnitCodeToMeters(crsMeta.verticalUnitCode);
  const explicitHorizUnit = linearUnitCodeToMeters(crsMeta.projLinearUnitCode);
  const vertScale = explicitVertUnit?.scale ?? crs?.verticalUnitToMeters ?? 1.0;
  const horizScale = explicitHorizUnit?.scale ?? crs?.horizontalUnitToMeters ?? 1.0;

  const midRawX = (minRawX + maxRawX) * 0.5;
  const midRawY = (minRawY + maxRawY) * 0.5;
  const midRawZ = (minRawZ + maxRawZ) * 0.5;

  let cloudCenterWgs84: GeoPoint;
  const isGeoreferenced = Boolean(crs && !crs.isLocalCartesian);

  if (isGeoreferenced && crs) {
    cloudCenterWgs84 = crs.toWgs84(midRawX, midRawY, midRawZ);
    if (!Number.isFinite(cloudCenterWgs84.lat) || !Number.isFinite(cloudCenterWgs84.lon)) {
      cloudCenterWgs84 = existingWorldOrigin ?? { lat: 37.7749, lon: -122.4194, alt: 0 };
    }
  } else {
    const base = existingWorldOrigin ?? { lat: 37.7749, lon: -122.4194, alt: 0 };
    cloudCenterWgs84 = { lat: base.lat, lon: base.lon, alt: base.alt };
  }

  const worldOrigin: GeoPoint = existingWorldOrigin ?? {
    lat: cloudCenterWgs84.lat,
    lon: cloudCenterWgs84.lon,
    alt: isGeoreferenced ? minRawZ * vertScale : cloudCenterWgs84.alt,
  };

  // Precompute fast tangent-plane Jacobian for projected georeferenced clouds (< 25 km span)
  // so 1.5M points project to Local ENU in ~20ms with sub-millimeter precision.
  const spanX = Math.max(1e-6, maxRawX - minRawX);
  const spanY = Math.max(1e-6, maxRawY - minRawY);
  const spanMetersApprox = crs?.isGeographic
    ? Math.max(spanX, spanY) * 111_320
    : Math.max(spanX, spanY) * horizScale;
  const useFastJacobian = Boolean(isGeoreferenced && crs && !crs.isGeographic && spanMetersApprox < 25_000);

  let centerEnuX = 0;
  let centerEnuZ = 0;
  let dEnuX_dRawX = horizScale;
  let dEnuZ_dRawX = 0;
  let dEnuX_dRawY = 0;
  let dEnuZ_dRawY = -horizScale;

  if (useFastJacobian && crs) {
    const cWgs = crs.toWgs84(midRawX, midRawY, minRawZ);
    const cEnu = wgs84ToLocalEnu(cWgs, worldOrigin);
    centerEnuX = cEnu.x;
    centerEnuZ = cEnu.z;

    const epsX = Math.max(1.0, spanX * 0.01);
    const epsY = Math.max(1.0, spanY * 0.01);
    const pxEnu = wgs84ToLocalEnu(crs.toWgs84(midRawX + epsX, midRawY, minRawZ), worldOrigin);
    const pyEnu = wgs84ToLocalEnu(crs.toWgs84(midRawX, midRawY + epsY, minRawZ), worldOrigin);

    dEnuX_dRawX = (pxEnu.x - cEnu.x) / epsX;
    dEnuZ_dRawX = (pxEnu.z - cEnu.z) / epsX;
    dEnuX_dRawY = (pyEnu.x - cEnu.x) / epsY;
    dEnuZ_dRawY = (pyEnu.z - cEnu.z) / epsY;
  }

  const positions = new Float32Array(outCount * 3);
  const colors = new Float32Array(outCount * 3);

  const zSpanRaw = Math.max(1e-4, maxRawZ - minRawZ);
  let minLocalX = Infinity;
  let maxLocalX = -Infinity;
  let minLocalY = Infinity;
  let maxLocalY = -Infinity;
  let minLocalZ = Infinity;
  let maxLocalZ = -Infinity;

  for (let i = 0; i < outCount; i++) {
    const ptIdx = i * stride;
    const base = offsetToPointData + ptIdx * pointRecordLength;
    const rx = view.getInt32(base, true) * scaleX + offsetX;
    const ry = view.getInt32(base + 4, true) * scaleY + offsetY;
    const rz = view.getInt32(base + 8, true) * scaleZ + offsetZ;

    let lx: number;
    let ly: number;
    let lz: number;

    if (useFastJacobian) {
      const dx = rx - midRawX;
      const dy = ry - midRawY;
      lx = centerEnuX + dx * dEnuX_dRawX + dy * dEnuX_dRawY;
      lz = centerEnuZ + dx * dEnuZ_dRawX + dy * dEnuZ_dRawY;
      ly = rz * vertScale - worldOrigin.alt;
    } else if (isGeoreferenced && crs) {
      const wgs = crs.toWgs84(rx, ry, rz);
      const enu = wgs84ToLocalEnu(wgs, worldOrigin);
      lx = enu.x;
      ly = enu.y;
      lz = enu.z;
    } else {
      lx = (rx - midRawX) * horizScale;
      lz = -(ry - midRawY) * horizScale;
      ly = (rz - minRawZ) * vertScale;
    }

    const i3 = i * 3;
    positions[i3] = lx;
    positions[i3 + 1] = ly;
    positions[i3 + 2] = lz;

    if (lx < minLocalX) minLocalX = lx;
    if (lx > maxLocalX) maxLocalX = lx;
    if (ly < minLocalY) minLocalY = ly;
    if (ly > maxLocalY) maxLocalY = ly;
    if (lz < minLocalZ) minLocalZ = lz;
    if (lz > maxLocalZ) maxLocalZ = lz;

    if (hasRgb && rgbOffset !== null) {
      colors[i3] = Math.min(1, view.getUint16(base + rgbOffset, true) / rgbDivisor);
      colors[i3 + 1] = Math.min(1, view.getUint16(base + rgbOffset + 2, true) / rgbDivisor);
      colors[i3 + 2] = Math.min(1, view.getUint16(base + rgbOffset + 4, true) / rgbDivisor);
    } else {
      const t = (rz - minRawZ) / zSpanRaw;
      const [er, eg, eb] = sampleElevationRamp(t);
      if (hasIntensityVariation) {
        const intensity = view.getUint16(base + 12, true);
        const normI = (intensity - minIntensity) / intensitySpan;
        // Blend subtle intensity shading (0.68..1.08) so ground/roof/road features stand out clearly
        const shade = 0.68 + Math.pow(normI, 0.7) * 0.4;
        colors[i3] = Math.min(1, er * shade);
        colors[i3 + 1] = Math.min(1, eg * shade);
        colors[i3 + 2] = Math.min(1, eb * shade);
      } else {
        colors[i3] = er;
        colors[i3 + 1] = eg;
        colors[i3 + 2] = eb;
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const discMap = getPointCloudDiscTexture();
  const material = new THREE.PointsMaterial({
    size: DEFAULT_POINT_CLOUD_SIZE,
    sizeAttenuation: false,
    vertexColors: true,
    map: discMap ?? undefined,
    alphaTest: discMap ? 0.35 : 0,
    transparent: false,
    opacity: 1,
    depthWrite: true,
  });

  const points = new THREE.Points(geometry, material);
  points.name = fileName.replace(/\.las$/i, '');
  points.userData.layerName = fileName;
  points.userData.isPointCloud = true;

  const group = new THREE.Group();
  group.name = fileName.replace(/\.las$/i, '');
  group.userData.isPointCloud = true;
  group.add(points);

  const bounds = createEmptyBounds();
  if (Number.isFinite(minLocalX) && Number.isFinite(maxLocalX)) {
    const corners: [number, number, number][] = [
      [minLocalX, minLocalY, minLocalZ],
      [maxLocalX, minLocalY, minLocalZ],
      [minLocalX, maxLocalY, maxLocalZ],
      [maxLocalX, maxLocalY, maxLocalZ],
    ];
    for (const [cx, cy, cz] of corners) {
      expandBounds(bounds, localEnuToWgs84({ x: cx, y: cy, z: cz }, worldOrigin));
    }
  } else {
    expandBounds(bounds, worldOrigin);
  }

  const crsInfo = isGeoreferenced && crs
    ? crs.info
    : getSpatialReferenceInfo(resolvedWkid ?? 4326);

  const noteParts: string[] = [
    `LAS ${versionMajor}.${versionMinor} · Format ${pointFormat}`,
    hasRgb ? 'RGB Color' : hasIntensityVariation ? 'Elevation + Intensity' : 'Elevation Ramp',
  ];
  if (stride > 1) {
    noteParts.push(
      `Displaying ${outCount.toLocaleString()} of ${actualTotalPoints.toLocaleString()} pts (1:${stride} stride)`,
    );
  } else {
    noteParts.push(`${outCount.toLocaleString()} pts`);
  }
  if (!isGeoreferenced) {
    noteParts.push('Local Cartesian (no CRS VLR detected)');
  }

  const meta: ModelLayerMeta = {
    id: `model-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: fileName.replace(/\.las$/i, ''),
    format: 'las',
    visible: true,
    opacity: 1,
    verticalOffset: 0,
    wireframe: false,
    pointSize: DEFAULT_POINT_CLOUD_SIZE,
    origin: { ...worldOrigin },
    spatialReference: crsInfo,
    bounds,
    stats: {
      nodeCount: 1,
      meshCount: 1,
      triangleCount: 0,
      vertexCount: outCount,
      fileSizeBytes: bytes.byteLength,
      textured: hasRgb,
    },
    notes: noteParts.join(' · '),
  };

  return {
    result: { meta, group },
    suggestedOrigin: worldOrigin,
  };
}
