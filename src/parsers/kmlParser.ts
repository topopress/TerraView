import { unzip } from 'fflate';
import type {
  GeoBounds,
  GeoPoint,
  KmlAltitudeMode,
  KmlFeature,
  KmlLayerMeta,
} from '../types/geospatial';
import {
  boundsCenter,
  compute3DDistance,
  createEmptyBounds,
  expandBounds,
} from '../geospatial/geoMath';

interface KmlStyleDef {
  color: string;
  opacity: number;
  width: number;
}

const DEFAULT_LINE_PALETTE = [
  '#f59e0b', // Survey amber
  '#38bdf8', // Precision sky cyan
  '#f43f5e', // Utility rose
  '#34d399', // Corridor emerald
  '#a78bfa', // Boundary violet
  '#fb923c', // Conduit orange
];

function unzipAsync(bytes: Uint8Array): Promise<Record<string, Uint8Array>> {
  return new Promise((resolve, reject) => {
    unzip(bytes, (err, result) => {
      if (err) reject(err);
      else resolve(result);
    });
  });
}

/**
 * KML encodes colors as 8-char hex `aabbggrr` (alpha, blue, green, red).
 */
function parseKmlColor(aabbggrr?: string | null): { color: string; opacity: number } | null {
  if (!aabbggrr) return null;
  const clean = aabbggrr.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{8}$/.test(clean)) return null;
  const aa = parseInt(clean.slice(0, 2), 16) / 255;
  const bb = clean.slice(2, 4);
  const gg = clean.slice(4, 6);
  const rr = clean.slice(6, 8);
  return {
    color: `#${rr}${gg}${bb}`.toLowerCase(),
    opacity: Math.max(0.15, Math.min(1, aa)),
  };
}

function parseAltitudeMode(raw?: string | null): KmlAltitudeMode {
  const val = (raw ?? '').trim();
  if (val === 'absolute') return 'absolute';
  if (val === 'relativeToGround') return 'relativeToGround';
  if (val === 'relativeToSeaFloor') return 'relativeToSeaFloor';
  if (val === 'clampToSeaFloor') return 'clampToSeaFloor';
  return 'clampToGround';
}

function parseCoordinatesString(raw: string): GeoPoint[] {
  const tokens = raw.trim().split(/\s+/);
  const points: GeoPoint[] = [];
  for (const token of tokens) {
    if (!token) continue;
    const parts = token.split(',');
    if (parts.length < 2) continue;
    const lon = Number(parts[0]);
    const lat = Number(parts[1]);
    const alt = parts.length >= 3 && parts[2] !== '' ? Number(parts[2]) : 0;
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      points.push({
        lat,
        lon,
        alt: Number.isFinite(alt) ? alt : 0,
      });
    }
  }
  return points;
}

function getDirectChildText(el: Element, localName: string): string | null {
  for (let i = 0; i < el.children.length; i++) {
    const child = el.children[i];
    if (child.localName === localName || child.tagName.endsWith(`:${localName}`)) {
      return child.textContent?.trim() ?? null;
    }
  }
  return null;
}

function findElementsByLocalName(root: Document | Element, localName: string): Element[] {
  const all = root.getElementsByTagName('*');
  const matches: Element[] = [];
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    if (el.localName === localName) {
      matches.push(el);
    }
  }
  return matches;
}

function extractStyleFromElement(styleEl: Element): KmlStyleDef | null {
  const lineStyle = findElementsByLocalName(styleEl, 'LineStyle')[0];
  const polyStyle = findElementsByLocalName(styleEl, 'PolyStyle')[0];
  const iconStyle = findElementsByLocalName(styleEl, 'IconStyle')[0];

  const colorText =
    (lineStyle ? getDirectChildText(lineStyle, 'color') : null) ??
    (polyStyle ? getDirectChildText(polyStyle, 'color') : null) ??
    (iconStyle ? getDirectChildText(iconStyle, 'color') : null);

  const widthText = lineStyle ? getDirectChildText(lineStyle, 'width') : null;
  const parsedColor = parseKmlColor(colorText);
  const width = widthText ? Math.max(1, Math.min(12, Number(widthText) || 2.5)) : 2.5;

  if (!parsedColor && !widthText) return null;
  return {
    color: parsedColor?.color ?? '#f59e0b',
    opacity: parsedColor?.opacity ?? 1,
    width,
  };
}

function computePathStats(points: GeoPoint[]): {
  minAlt: number;
  maxAlt: number;
  lengthMeters: number;
} {
  let minAlt = Infinity;
  let maxAlt = -Infinity;
  let lengthMeters = 0;

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.alt < minAlt) minAlt = p.alt;
    if (p.alt > maxAlt) maxAlt = p.alt;
    if (i > 0) {
      lengthMeters += compute3DDistance(points[i - 1], p).slope;
    }
  }

  return {
    minAlt: Number.isFinite(minAlt) ? minAlt : 0,
    maxAlt: Number.isFinite(maxAlt) ? maxAlt : 0,
    lengthMeters,
  };
}

/**
 * Parse a KML XML string into elevated 3D linework, polygons, tracks, and point placemarks.
 */
export function parseKmlText(
  fileName: string,
  kmlXml: string,
  format: 'kml' | 'kmz',
  fileSizeBytes: number,
  paletteOffset = 0,
): KmlLayerMeta {
  const parser = new DOMParser();
  const doc = parser.parseFromString(kmlXml, 'application/xml');
  const parseError = doc.querySelector('parsererror');
  if (parseError) {
    throw new Error(`Invalid KML XML in ${fileName}: ${parseError.textContent?.slice(0, 120) ?? 'parse error'}`);
  }

  // 1. Collect named <Style> definitions
  const styles = new Map<string, KmlStyleDef>();
  for (const styleEl of findElementsByLocalName(doc, 'Style')) {
    const id = styleEl.getAttribute('id');
    if (!id) continue;
    const def = extractStyleFromElement(styleEl);
    if (def) styles.set(id, def);
  }

  // 2. Resolve <StyleMap> -> normal style
  for (const styleMapEl of findElementsByLocalName(doc, 'StyleMap')) {
    const mapId = styleMapEl.getAttribute('id');
    if (!mapId) continue;
    const pairs = findElementsByLocalName(styleMapEl, 'Pair');
    for (const pair of pairs) {
      const key = getDirectChildText(pair, 'key');
      const styleUrl = getDirectChildText(pair, 'styleUrl')?.replace(/^#/, '');
      if (key === 'normal' && styleUrl && styles.has(styleUrl)) {
        styles.set(mapId, styles.get(styleUrl)!);
      }
    }
  }

  const features: KmlFeature[] = [];
  const bounds: GeoBounds = createEmptyBounds();
  let totalLengthMeters = 0;
  let featureIdx = 0;

  const docName =
    findElementsByLocalName(doc, 'Document')[0]
      ? getDirectChildText(findElementsByLocalName(doc, 'Document')[0], 'name')
      : null;

  const placemarks = findElementsByLocalName(doc, 'Placemark');

  for (const pm of placemarks) {
    const pmName = getDirectChildText(pm, 'name') || `Feature ${featureIdx + 1}`;
    const pmDesc = getDirectChildText(pm, 'description') ?? undefined;

    // Resolve style (inline overrides styleUrl)
    const styleUrl = getDirectChildText(pm, 'styleUrl')?.replace(/^#/, '');
    const inlineStyleEl = findElementsByLocalName(pm, 'Style')[0];
    const inlineStyle = inlineStyleEl ? extractStyleFromElement(inlineStyleEl) : null;
    const refStyle = styleUrl ? styles.get(styleUrl) : null;
    const fallbackColor = DEFAULT_LINE_PALETTE[(paletteOffset + featureIdx) % DEFAULT_LINE_PALETTE.length];

    const resolvedStyle: KmlStyleDef = inlineStyle ??
      refStyle ?? {
        color: fallbackColor,
        opacity: 1,
        width: 2.8,
      };

    const pushFeature = (
      geometryType: 'LineString' | 'Polygon' | 'Point',
      coords: GeoPoint[],
      geomEl: Element,
    ) => {
      if (coords.length === 0) return;
      if (geometryType === 'LineString' && coords.length < 2) return;
      if (geometryType === 'Polygon' && coords.length < 3) return;

      const altMode = parseAltitudeMode(getDirectChildText(geomEl, 'altitudeMode'));
      const extrude = getDirectChildText(geomEl, 'extrude') === '1';
      const stats = computePathStats(coords);

      for (const pt of coords) expandBounds(bounds, pt);
      totalLengthMeters += stats.lengthMeters;

      features.push({
        id: `feat-${featureIdx++}`,
        name: pmName,
        description: pmDesc,
        geometryType,
        coordinates: coords,
        altitudeMode: altMode,
        extrude,
        color: resolvedStyle.color,
        opacity: resolvedStyle.opacity,
        width: resolvedStyle.width,
        minAlt: stats.minAlt,
        maxAlt: stats.maxAlt,
        lengthMeters: stats.lengthMeters,
      });
    };

    // LineStrings
    for (const ls of findElementsByLocalName(pm, 'LineString')) {
      const coordText = getDirectChildText(ls, 'coordinates');
      if (coordText) {
        pushFeature('LineString', parseCoordinatesString(coordText), ls);
      }
    }

    // Google Earth gx:Track
    for (const track of findElementsByLocalName(pm, 'Track')) {
      const gxCoords = findElementsByLocalName(track, 'coord');
      const pts: GeoPoint[] = [];
      for (const c of gxCoords) {
        const parts = (c.textContent ?? '').trim().split(/\s+/);
        if (parts.length >= 2) {
          const lon = Number(parts[0]);
          const lat = Number(parts[1]);
          const alt = parts.length >= 3 ? Number(parts[2]) : 0;
          if (Number.isFinite(lat) && Number.isFinite(lon)) {
            pts.push({ lat, lon, alt: Number.isFinite(alt) ? alt : 0 });
          }
        }
      }
      if (pts.length >= 2) {
        pushFeature('LineString', pts, track);
      }
    }

    // Polygons (outer & inner rings)
    for (const poly of findElementsByLocalName(pm, 'Polygon')) {
      const rings = findElementsByLocalName(poly, 'LinearRing');
      for (const ring of rings) {
        const coordText = getDirectChildText(ring, 'coordinates');
        if (coordText) {
          pushFeature('Polygon', parseCoordinatesString(coordText), poly);
        }
      }
    }

    // Standalone LinearRings not inside a Polygon
    for (const ring of findElementsByLocalName(pm, 'LinearRing')) {
      if (ring.closest('Polygon')) continue;
      const coordText = getDirectChildText(ring, 'coordinates');
      if (coordText) {
        pushFeature('Polygon', parseCoordinatesString(coordText), ring);
      }
    }

    // Points
    for (const ptEl of findElementsByLocalName(pm, 'Point')) {
      const coordText = getDirectChildText(ptEl, 'coordinates');
      if (coordText) {
        pushFeature('Point', parseCoordinatesString(coordText), ptEl);
      }
    }
  }

  if (features.length === 0) {
    throw new Error(`No 3D linework, polygons, or points found in ${fileName}.`);
  }

  const center = boundsCenter(bounds);

  return {
    id: `kml-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: docName || fileName.replace(/\.(kml|kmz)$/i, ''),
    format,
    visible: true,
    opacity: 1,
    verticalOffset: 0,
    colorOverride: null,
    lineWidthScale: 1,
    showCurtains: features.some((f) => f.extrude),
    showVertices: false,
    altitudeModeOverride: 'absolute',
    bounds,
    center,
    features,
    fileSizeBytes,
    totalLengthMeters,
  };
}

/**
 * Parse a .kml or zipped .kmz file into a KmlLayerMeta.
 */
export async function parseKmlOrKmzFile(
  fileName: string,
  bytes: Uint8Array,
  paletteOffset = 0,
): Promise<KmlLayerMeta> {
  const isKmz = fileName.toLowerCase().endsWith('.kmz') || (bytes[0] === 0x50 && bytes[1] === 0x4b);

  if (isKmz) {
    const entries = await unzipAsync(bytes);
    const kmlKeys = Object.keys(entries).filter((k) => k.toLowerCase().endsWith('.kml'));
    if (kmlKeys.length === 0) {
      throw new Error(`No .kml document found inside ${fileName}.`);
    }
    // Prefer doc.kml at root, otherwise first .kml entry
    const primaryKey =
      kmlKeys.find((k) => k.toLowerCase() === 'doc.kml') ??
      kmlKeys.find((k) => k.toLowerCase().endsWith('/doc.kml')) ??
      kmlKeys[0];

    const kmlText = new TextDecoder('utf-8').decode(entries[primaryKey]);
    return parseKmlText(fileName, kmlText, 'kmz', bytes.byteLength, paletteOffset);
  }

  const kmlText = new TextDecoder('utf-8').decode(bytes);
  return parseKmlText(fileName, kmlText, 'kml', bytes.byteLength, paletteOffset);
}
