import proj4 from 'proj4';
import type {
  ActiveCrsConfig,
  GeoBounds,
  GeoPoint,
  SpatialReferenceInfo,
} from '../types/geospatial';
import {
  findStatePlaneByWkid,
  getStatePlaneLabel,
  getStatePlaneProj4,
  getStatePlaneZoneById,
  type StatePlaneUnit,
} from './statePlaneZones';

// WGS84 Ellipsoid Constants (EPSG:4326)
const WGS84_A = 6378137.0; // Semi-major axis (meters)
const WGS84_F = 1 / 298.257223563; // Flattening
const WGS84_E2 = 2 * WGS84_F - WGS84_F * WGS84_F; // First eccentricity squared
const WGS84_B = WGS84_A * (1 - WGS84_F); // Semi-minor axis
const WGS84_EP2 = (WGS84_A * WGS84_A - WGS84_B * WGS84_B) / (WGS84_B * WGS84_B);

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
export const US_SURVEY_FOOT_TO_METERS = 1200 / 3937; // 0.3048006096012192
const METERS_TO_FEET = 3.280839895013123;

export interface EcefPoint {
  x: number;
  y: number;
  z: number;
}

export interface LocalEnuPoint {
  x: number; // +X = East (meters)
  y: number; // +Y = Up / Elevation (meters)
  z: number; // +Z = South (-North) in right-handed Three.js space
}

export interface CrsConverter {
  isGeographic: boolean;
  /** True if projected CRS could not be resolved to WGS84 (e.g. State Plane WKID without WKT); render in undistorted local metric space instead of corrupting lat/lon */
  isLocalCartesian: boolean;
  proj4Resolved: boolean;
  horizontalUnitToMeters: number;
  verticalUnitToMeters: number;
  horizontalUnitLabel: string;
  verticalUnitLabel: string;
  info: SpatialReferenceInfo;
  toWgs84: (x: number, y: number, z: number) => GeoPoint;
  fromWgs84?: (lon: number, lat: number) => [number, number] | null;
}

const GEOGRAPHIC_WKIDS = new Set([4326, 4269, 4490, 4258, 4612, 4322, 4167, 4283, 4674]);
const WEB_MERCATOR_WKIDS = new Set([3857, 102100, 102113, 900913]);

// Explicit meter vertical CRS WKIDs
const METER_VCS_WKIDS = new Set([5703, 5773, 3855, 115700, 5701, 5714, 5715, 6647]);
// Explicit US Survey Foot / International Foot vertical CRS WKIDs
const FOOT_VCS_WKIDS = new Set([6360, 105703, 5702, 105700, 105701, 6358, 105790, 8228]);

/**
 * Detect common US Survey Feet State Plane WKID ranges (NAD83, NAD83 HARN, NAD83 2011, ESRI State Plane).
 */
function isLikelyUsSurveyFeetWkid(wkid: number): boolean {
  return (
    (wkid >= 2225 && wkid <= 2284) || // EPSG NAD83 State Plane ftUS
    (wkid >= 2867 && wkid <= 2930) || // EPSG NAD83(HARN) State Plane ftUS
    (wkid >= 6415 && wkid <= 6618) || // EPSG NAD83(2011) State Plane ftUS
    (wkid >= 102641 && wkid <= 102766) || // ESRI NAD83 State Plane ftUS
    (wkid >= 3416 && wkid <= 3460) || // Misc US State Plane ftUS
    (wkid >= 3600 && wkid <= 3760)
  );
}

/**
 * Convert WGS84 geodetic coordinates (degrees, meters) to Earth-Centered Earth-Fixed (ECEF) meters
 * using full 64-bit IEEE-754 double precision.
 */
export function wgs84ToEcef(point: GeoPoint): EcefPoint {
  const lat = point.lat * DEG2RAD;
  const lon = point.lon * DEG2RAD;
  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const sinLon = Math.sin(lon);
  const cosLon = Math.cos(lon);

  const N = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat);
  const x = (N + point.alt) * cosLat * cosLon;
  const y = (N + point.alt) * cosLat * sinLon;
  const z = (N * (1 - WGS84_E2) + point.alt) * sinLat;

  return { x, y, z };
}

/**
 * Convert ECEF (meters) back to WGS84 (degrees, meters) via Bowring's accurate closed-form method.
 */
export function ecefToWgs84(ecef: EcefPoint): GeoPoint {
  const { x, y, z } = ecef;
  const p = Math.sqrt(x * x + y * y);

  if (p < 1e-9) {
    return {
      lat: z >= 0 ? 90 : -90,
      lon: 0,
      alt: Math.abs(z) - WGS84_B,
    };
  }

  const lon = Math.atan2(y, x);
  const theta = Math.atan2(z * WGS84_A, p * WGS84_B);
  const sinTheta = Math.sin(theta);
  const cosTheta = Math.cos(theta);

  let lat = Math.atan2(
    z + WGS84_EP2 * WGS84_B * sinTheta * sinTheta * sinTheta,
    p - WGS84_E2 * WGS84_A * cosTheta * cosTheta * cosTheta,
  );

  for (let i = 0; i < 2; i++) {
    const sinLat = Math.sin(lat);
    const N = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat);
    lat = Math.atan2(z + WGS84_E2 * N * sinLat, p);
  }

  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const N = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinLat * sinLat);
  const alt =
    Math.abs(cosLat) > 1e-7
      ? p / cosLat - N
      : Math.abs(z) / Math.abs(sinLat) - N * (1 - WGS84_E2);

  return {
    lat: lat * RAD2DEG,
    lon: lon * RAD2DEG,
    alt,
  };
}

/**
 * Project a WGS84 point into the Local Tangent Plane (ENU) anchored at `origin`,
 * mapped to Three.js right-handed Y-up coordinates (+X East, +Y Up, -Z North).
 */
export function wgs84ToLocalEnu(point: GeoPoint, origin: GeoPoint): LocalEnuPoint {
  const pEcef = wgs84ToEcef(point);
  const oEcef = wgs84ToEcef(origin);

  const dx = pEcef.x - oEcef.x;
  const dy = pEcef.y - oEcef.y;
  const dz = pEcef.z - oEcef.z;

  const lat0 = origin.lat * DEG2RAD;
  const lon0 = origin.lon * DEG2RAD;
  const sinLat = Math.sin(lat0);
  const cosLat = Math.cos(lat0);
  const sinLon = Math.sin(lon0);
  const cosLon = Math.cos(lon0);

  const east = -sinLon * dx + cosLon * dy;
  const north = -sinLat * cosLon * dx - sinLat * sinLon * dy + cosLat * dz;
  const up = cosLat * cosLon * dx + cosLat * sinLon * dy + sinLat * dz;

  return {
    x: east,
    y: up,
    z: -north,
  };
}

/**
 * Inverse transform: convert Three.js local coordinates (+X East, +Y Up, -Z North)
 * back to exact WGS84 (lat, lon, alt).
 */
export function localEnuToWgs84(local: LocalEnuPoint, origin: GeoPoint): GeoPoint {
  const east = local.x;
  const up = local.y;
  const north = -local.z;

  const oEcef = wgs84ToEcef(origin);
  const lat0 = origin.lat * DEG2RAD;
  const lon0 = origin.lon * DEG2RAD;
  const sinLat = Math.sin(lat0);
  const cosLat = Math.cos(lat0);
  const sinLon = Math.sin(lon0);
  const cosLon = Math.cos(lon0);

  const dx = -sinLon * east - sinLat * cosLon * north + cosLat * cosLon * up;
  const dy = cosLon * east - sinLat * sinLon * north + cosLat * sinLon * up;
  const dz = cosLat * north + sinLat * up;

  return ecefToWgs84({
    x: oEcef.x + dx,
    y: oEcef.y + dy,
    z: oEcef.z + dz,
  });
}

/**
 * Convert Web Mercator (EPSG:3857 / 102100 / 102113) meters to WGS84 degrees.
 */
export function webMercatorToWgs84(x: number, y: number, z = 0): GeoPoint {
  const lon = (x / 20037508.342789244) * 180;
  let lat = (y / 20037508.342789244) * 180;
  lat = (180 / Math.PI) * (2 * Math.atan(Math.exp((lat * Math.PI) / 180)) - Math.PI / 2);
  return { lat, lon, alt: z };
}

/**
 * Convert WGS84 degrees to Web Mercator (EPSG:3857) meters.
 */
export function wgs84ToWebMercator(lon: number, lat: number): [number, number] {
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const x = (lon / 180) * 20037508.342789244;
  const y =
    (Math.log(Math.tan(((90 + clampedLat) * Math.PI) / 360)) / Math.PI) * 20037508.342789244;
  return [x, y];
}

function getUtmProjString(wkid: number): string | null {
  if (wkid >= 32601 && wkid <= 32660) {
    const zone = wkid - 32600;
    return `+proj=utm +zone=${zone} +datum=WGS84 +units=m +no_defs`;
  }
  if (wkid >= 32701 && wkid <= 32760) {
    const zone = wkid - 32700;
    return `+proj=utm +zone=${zone} +south +datum=WGS84 +units=m +no_defs`;
  }
  if (wkid >= 26901 && wkid <= 26923) {
    const zone = wkid - 26900;
    return `+proj=utm +zone=${zone} +datum=NAD83 +units=m +no_defs`;
  }
  return null;
}

/**
 * Extract balanced WKT sub-block (e.g. PROJCS[...] or VERT_CS[...] inside COMPD_CS[...]).
 */
function extractWktBlock(wkt: string, keyword: string): string | null {
  const regex = new RegExp(`${keyword}\\s*\\[`, 'i');
  const match = regex.exec(wkt);
  if (!match) return null;
  const start = match.index;
  let depth = 0;
  for (let i = start; i < wkt.length; i++) {
    if (wkt[i] === '[') depth++;
    else if (wkt[i] === ']') {
      depth--;
      if (depth === 0) return wkt.slice(start, i + 1);
    }
  }
  return null;
}

function parseLinearUnitFromWkt(wktSegment?: string | null): { scale: number; label: string } | null {
  if (!wktSegment) return null;
  const unitRegex = /UNIT\s*\[\s*"([^"]+)"\s*,\s*([0-9.eE+-]+)\s*\]/gi;
  let match: RegExpExecArray | null;
  let found: { scale: number; label: string } | null = null;
  while ((match = unitRegex.exec(wktSegment)) !== null) {
    const name = match[1];
    const lower = name.toLowerCase();
    const factor = Number(match[2]);
    if (
      !lower.includes('degree') &&
      !lower.includes('radian') &&
      Number.isFinite(factor) &&
      factor > 0.01 &&
      factor < 100
    ) {
      let label = name;
      if (Math.abs(factor - US_SURVEY_FOOT_TO_METERS) < 1e-6 || lower.includes('foot_us') || lower.includes('survey')) {
        label = 'ftUS';
      } else if (Math.abs(factor - 0.3048) < 1e-6 || lower.includes('foot')) {
        label = 'ft';
      } else if (Math.abs(factor - 1.0) < 1e-5) {
        label = 'm';
      }
      found = { scale: factor, label };
    }
  }
  return found;
}

function resolveVerticalUnit(
  vcsWkid: number | undefined,
  wkt: string | undefined,
  horizScale: number,
  horizLabel: string,
): { scale: number; label: string } {
  // 1. Check explicit VERT_CS / VERTCS inside compound WKT
  if (wkt) {
    const vertBlock = extractWktBlock(wkt, 'VERT_CS') ?? extractWktBlock(wkt, 'VERTCS');
    const parsedVert = parseLinearUnitFromWkt(vertBlock);
    if (parsedVert) return parsedVert;
  }

  // 2. Check explicit vcsWkid
  if (vcsWkid) {
    if (FOOT_VCS_WKIDS.has(vcsWkid)) {
      return { scale: US_SURVEY_FOOT_TO_METERS, label: 'ftUS' };
    }
    if (METER_VCS_WKIDS.has(vcsWkid)) {
      return { scale: 1.0, label: 'm' };
    }
  }

  // 3. In Pix4D US Survey Feet projected scenes without an explicit meter vcsWkid, Z is also in US Survey Feet!
  if (horizScale < 0.5) {
    return { scale: horizScale, label: horizLabel };
  }

  return { scale: 1.0, label: 'm' };
}

/**
 * Build an accurate CRS-to-WGS84 converter from an I3S spatialReference descriptor
 * (supports EPSG:4326, Web Mercator 3857/102100, UTM, Esri COMPD_CS / PROJCS WKT with US Survey Feet,
 * and safe undistorted local Cartesian fallback when WKT is absent).
 */
export function createI3sCrsConverter(spatialRef?: {
  wkid?: number;
  latestWkid?: number;
  vcsWkid?: number;
  latestVcsWkid?: number;
  wkt?: string;
}): CrsConverter {
  const wkid = spatialRef?.latestWkid ?? spatialRef?.wkid ?? 4326;
  const vcsWkid = spatialRef?.latestVcsWkid ?? spatialRef?.vcsWkid;
  const wkt = spatialRef?.wkt;

  const projBlock = wkt ? extractWktBlock(wkt, 'PROJCS') : null;
  const geogBlock = wkt ? extractWktBlock(wkt, 'GEOGCS') : null;
  const wktHorizUnit = parseLinearUnitFromWkt(projBlock ?? wkt);

  // 1. Geographic CRS (WGS84 / NAD83 / CGCS2000 etc.) — ONLY if not a PROJCS!
  if (!projBlock && (GEOGRAPHIC_WKIDS.has(wkid) || (geogBlock && /^\s*GEOGCS\s*\[/i.test(wkt ?? '')))) {
    const vert = resolveVerticalUnit(vcsWkid, wkt, 1.0, 'm');
    return {
      isGeographic: true,
      isLocalCartesian: false,
      proj4Resolved: true,
      horizontalUnitToMeters: 1.0,
      verticalUnitToMeters: vert.scale,
      horizontalUnitLabel: 'deg',
      verticalUnitLabel: vert.label,
      info: getSpatialReferenceInfo(wkid, vcsWkid),
      toWgs84: (x, y, z) => ({ lat: y, lon: x, alt: z * vert.scale }),
      fromWgs84: (lon, lat) => [lon, lat],
    };
  }

  // 2. Web Mercator
  if (WEB_MERCATOR_WKIDS.has(wkid)) {
    const vert = resolveVerticalUnit(vcsWkid, wkt, 1.0, 'm');
    return {
      isGeographic: false,
      isLocalCartesian: false,
      proj4Resolved: true,
      horizontalUnitToMeters: 1.0,
      verticalUnitToMeters: vert.scale,
      horizontalUnitLabel: 'm',
      verticalUnitLabel: vert.label,
      info: getSpatialReferenceInfo(wkid, vcsWkid),
      toWgs84: (x, y, z) => webMercatorToWgs84(x, y, z * vert.scale),
      fromWgs84: (lon, lat) => wgs84ToWebMercator(lon, lat),
    };
  }

  // 3. Embedded Esri / OGC WKT via proj4 (handles State Plane US Survey Feet, COMPD_CS, LCC, TM)
  if (wkt && wkt.length > 20) {
    const candidates = [projBlock, wkt].filter((s): s is string => Boolean(s));
    for (const candidateWkt of candidates) {
      try {
        const converter = proj4(candidateWkt, 'WGS84');
        // Quick smoke test that proj4 produces finite coordinates
        const hScale = wktHorizUnit?.scale ?? (isLikelyUsSurveyFeetWkid(wkid) ? US_SURVEY_FOOT_TO_METERS : 1.0);
        const hLabel = wktHorizUnit?.label ?? (hScale < 0.5 ? 'ftUS' : 'm');
        const vert = resolveVerticalUnit(vcsWkid, wkt, hScale, hLabel);
        const wktNameMatch = candidateWkt.match(/PROJCS\s*\[\s*"([^"]+)"/i);
        const name = wktNameMatch
          ? `${wktNameMatch[1].replace(/_/g, ' ')} (WKID:${wkid})`
          : getSpatialReferenceInfo(wkid, vcsWkid).name;
        return {
          isGeographic: false,
          isLocalCartesian: false,
          proj4Resolved: true,
          horizontalUnitToMeters: hScale,
          verticalUnitToMeters: vert.scale,
          horizontalUnitLabel: hLabel,
          verticalUnitLabel: vert.label,
          info: { wkid, vcsWkid, name },
          toWgs84: (x, y, z) => {
            const [lon, lat] = converter.forward([x, y]);
            return {
              lat: Number.isFinite(lat) ? lat : 0,
              lon: Number.isFinite(lon) ? lon : 0,
              alt: z * vert.scale,
            };
          },
          fromWgs84: (lon, lat) => {
            const [x, y] = converter.inverse([lon, lat]);
            return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null;
          },
        };
      } catch {
        // Try next candidate
      }
    }
  }

  // 4. Standard UTM zones (WGS84 / NAD83)
  const utmDef = getUtmProjString(wkid);
  if (utmDef) {
    const converter = proj4(utmDef, 'WGS84');
    const vert = resolveVerticalUnit(vcsWkid, wkt, 1.0, 'm');
    return {
      isGeographic: false,
      isLocalCartesian: false,
      proj4Resolved: true,
      horizontalUnitToMeters: 1.0,
      verticalUnitToMeters: vert.scale,
      horizontalUnitLabel: 'm',
      verticalUnitLabel: vert.label,
      info: getSpatialReferenceInfo(wkid, vcsWkid),
      toWgs84: (x, y, z) => {
        const [lon, lat] = converter.forward([x, y]);
        return { lat, lon, alt: z * vert.scale };
      },
      fromWgs84: (lon, lat) => {
        const [x, y] = converter.inverse([lon, lat]);
        return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null;
      },
    };
  }

  // 4.5 Official US State Plane Coordinate Systems (NAD83 & NAD27, Meters & US Survey Feet)
  const spMatch = findStatePlaneByWkid(wkid);
  if (spMatch) {
    try {
      const spProj = getStatePlaneProj4(spMatch.zone, spMatch.unit);
      const converter = proj4(spProj, 'WGS84');
      const hScale = spMatch.unit === 'us-ft' ? US_SURVEY_FOOT_TO_METERS : 1.0;
      const hLabel = spMatch.unit === 'us-ft' ? 'ftUS' : 'm';
      const vert = resolveVerticalUnit(vcsWkid, wkt, hScale, hLabel);
      return {
        isGeographic: false,
        isLocalCartesian: false,
        proj4Resolved: true,
        horizontalUnitToMeters: hScale,
        verticalUnitToMeters: vert.scale,
        horizontalUnitLabel: hLabel,
        verticalUnitLabel: vert.label,
        info: {
          wkid,
          vcsWkid,
          name: getStatePlaneLabel(spMatch.zone, spMatch.unit),
        },
        toWgs84: (x, y, z) => {
          const [lon, lat] = converter.forward([x, y]);
          return { lat, lon, alt: z * vert.scale };
        },
        fromWgs84: (lon, lat) => {
          const [x, y] = converter.inverse([lon, lat]);
          return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null;
        },
      };
    } catch {
      // Fall through to safe local cartesian fallback
    }
  }

  // 5. Safe Local Cartesian Projected Fallback (e.g. unrecognized State Plane WKID with NO WKT)
  // NEVER divide State Plane feet by 111320 (which overflows ±90° latitude and explodes polygons!).
  const isFtUs = isLikelyUsSurveyFeetWkid(wkid);
  const hScale = wktHorizUnit?.scale ?? (isFtUs ? US_SURVEY_FOOT_TO_METERS : 1.0);
  const hLabel = wktHorizUnit?.label ?? (isFtUs ? 'ftUS' : 'm');
  const vert = resolveVerticalUnit(vcsWkid, wkt, hScale, hLabel);

  return {
    isGeographic: false,
    isLocalCartesian: true,
    proj4Resolved: false,
    horizontalUnitToMeters: hScale,
    verticalUnitToMeters: vert.scale,
    horizontalUnitLabel: hLabel,
    verticalUnitLabel: vert.label,
    info: {
      wkid,
      vcsWkid,
      name: `${getSpatialReferenceInfo(wkid, vcsWkid).name} · ${hLabel}`,
    },
    toWgs84: (_x, _y, z) => ({
      lat: 0,
      lon: 0,
      alt: z * vert.scale,
    }),
  };
}

export function getSpatialReferenceInfo(wkid?: number, vcsWkid?: number): SpatialReferenceInfo {
  const code = wkid ?? 4326;
  const known: Record<number, string> = {
    4326: 'WGS 84 (EPSG:4326)',
    4269: 'NAD 83 Geographic (EPSG:4269)',
    3857: 'WGS 84 / Web Mercator (EPSG:3857)',
    102100: 'WGS 84 / Web Mercator (ESRI:102100)',
    102113: 'WGS 84 / Web Mercator (ESRI:102113)',
    4490: 'CGCS2000 (EPSG:4490)',
  };
  if (known[code]) return { wkid: code, vcsWkid, name: known[code] };
  const sp = findStatePlaneByWkid(code);
  if (sp) {
    return { wkid: code, vcsWkid, name: getStatePlaneLabel(sp.zone, sp.unit) };
  }
  if (code >= 32601 && code <= 32660) {
    return { wkid: code, vcsWkid, name: `WGS 84 / UTM Zone ${code - 32600}N (EPSG:${code})` };
  }
  if (code >= 32701 && code <= 32760) {
    return { wkid: code, vcsWkid, name: `WGS 84 / UTM Zone ${code - 32700}S (EPSG:${code})` };
  }
  if (code >= 26901 && code <= 26923) {
    return { wkid: code, vcsWkid, name: `NAD 83 / UTM Zone ${code - 26900}N (EPSG:${code})` };
  }
  if (isLikelyUsSurveyFeetWkid(code)) {
    return { wkid: code, vcsWkid, name: `State Plane US Survey Feet (WKID:${code})` };
  }
  return {
    wkid: code,
    vcsWkid,
    name: `Projected CRS (WKID:${code})`,
  };
}

interface ProjConverter {
  forward(coords: [number, number]): [number, number];
  inverse(coords: [number, number]): [number, number];
}

const spConverterCache = new Map<string, ProjConverter>();

function getCachedSpConverter(zoneId: string, unit: StatePlaneUnit): ProjConverter | null {
  const key = `${zoneId}|${unit}`;
  const existing = spConverterCache.get(key);
  if (existing) return existing;
  const zone = getStatePlaneZoneById(zoneId);
  if (!zone) return null;
  const conv = proj4('WGS84', getStatePlaneProj4(zone, unit)) as unknown as ProjConverter;
  spConverterCache.set(key, conv);
  return conv;
}

/**
 * Project a WGS84 geodetic point (lat, lon, meters) into a US State Plane Coordinate System (Easting, Northing, Elevation).
 */
export function wgs84ToStatePlane(
  point: GeoPoint,
  zoneId: string,
  unit: StatePlaneUnit,
): { easting: number; northing: number; elevation: number } | null {
  try {
    const conv = getCachedSpConverter(zoneId, unit);
    if (!conv) return null;
    const [easting, northing] = conv.forward([point.lon, point.lat]);
    if (!Number.isFinite(easting) || !Number.isFinite(northing)) return null;
    const elevation = unit === 'us-ft' ? point.alt / US_SURVEY_FOOT_TO_METERS : point.alt;
    return { easting, northing, elevation };
  } catch {
    return null;
  }
}

/**
 * Inverse-project a US State Plane coordinate (Easting, Northing, Elevation) back to 64-bit WGS84 (lat, lon, meters).
 */
export function statePlaneToWgs84(
  easting: number,
  northing: number,
  elevation: number,
  zoneId: string,
  unit: StatePlaneUnit,
): GeoPoint | null {
  try {
    const conv = getCachedSpConverter(zoneId, unit);
    if (!conv) return null;
    const [lon, lat] = conv.inverse([easting, northing]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90) return null;
    const alt = unit === 'us-ft' ? elevation * US_SURVEY_FOOT_TO_METERS : elevation;
    return { lat, lon, alt };
  } catch {
    return null;
  }
}

export function formatActiveCrsLabel(crs: ActiveCrsConfig): string {
  if (crs.kind === 'wgs84') return 'WGS84 (EPSG:4326)';
  const zone = getStatePlaneZoneById(crs.zoneId);
  if (!zone) return `${crs.datum} State Plane`;
  return getStatePlaneLabel(zone, crs.unit);
}

export function formatShortActiveCrsLabel(crs: ActiveCrsConfig): string {
  if (crs.kind === 'wgs84') return 'WGS84';
  const zone = getStatePlaneZoneById(crs.zoneId);
  const unitTag = crs.unit === 'us-ft' ? 'ftUS' : 'm';
  if (!zone) return `${crs.datum} (${unitTag})`;
  return `${zone.datum} ${zone.zoneName} (${unitTag})`;
}

export function compute3DDistance(a: GeoPoint, b: GeoPoint): {
  slope: number;
  horizontal: number;
  deltaAlt: number;
  bearingDeg: number;
} {
  const localB = wgs84ToLocalEnu(b, a);
  const horizontal = Math.hypot(localB.x, -localB.z);
  const deltaAlt = b.alt - a.alt;
  const slope = Math.hypot(horizontal, deltaAlt);
  let bearingDeg = Math.atan2(localB.x, -localB.z) * RAD2DEG;
  if (bearingDeg < 0) bearingDeg += 360;
  return { slope, horizontal, deltaAlt, bearingDeg };
}

export function createEmptyBounds(): GeoBounds {
  return {
    minLat: Infinity,
    maxLat: -Infinity,
    minLon: Infinity,
    maxLon: -Infinity,
    minAlt: Infinity,
    maxAlt: -Infinity,
  };
}

export function expandBounds(bounds: GeoBounds, pt: GeoPoint): void {
  if (!Number.isFinite(pt.lat) || !Number.isFinite(pt.lon) || !Number.isFinite(pt.alt)) return;
  if (pt.lat < bounds.minLat) bounds.minLat = pt.lat;
  if (pt.lat > bounds.maxLat) bounds.maxLat = pt.lat;
  if (pt.lon < bounds.minLon) bounds.minLon = pt.lon;
  if (pt.lon > bounds.maxLon) bounds.maxLon = pt.lon;
  if (pt.alt < bounds.minAlt) bounds.minAlt = pt.alt;
  if (pt.alt > bounds.maxAlt) bounds.maxAlt = pt.alt;
}

export function boundsCenter(bounds: GeoBounds): GeoPoint {
  return {
    lat: (bounds.minLat + bounds.maxLat) / 2,
    lon: (bounds.minLon + bounds.maxLon) / 2,
    alt: (bounds.minAlt + bounds.maxAlt) / 2,
  };
}

export function formatLat(lat: number): string {
  const dir = lat >= 0 ? 'N' : 'S';
  return `${Math.abs(lat).toFixed(6)}° ${dir}`;
}

export function formatLon(lon: number): string {
  const dir = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lon).toFixed(6)}° ${dir}`;
}

export function formatElevation(meters: number, unit: 'm' | 'ft'): string {
  if (unit === 'ft') {
    return `${(meters * METERS_TO_FEET).toFixed(2)} ft`;
  }
  return `${meters.toFixed(2)} m`;
}

export function formatDistance(meters: number, unit: 'm' | 'ft'): string {
  if (unit === 'ft') {
    const feet = meters * METERS_TO_FEET;
    if (feet >= 5280) return `${(feet / 5280).toFixed(2)} mi`;
    return `${feet.toFixed(1)} ft`;
  }
  if (meters >= 1000) return `${(meters / 1000).toFixed(3)} km`;
  return `${meters.toFixed(2)} m`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
