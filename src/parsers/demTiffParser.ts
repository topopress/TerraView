import * as THREE from 'three';
import { fromArrayBuffer } from 'geotiff';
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

const MAX_DEM_GRID_DIM = 384;

export interface DemSpatialData {
  vertexCount: number;
  /** Native DEM map coordinates [x0, y0, x1, y1, ...] in the DEM's CRS (if georeferenced/bbox present) */
  nativeCoords: Float64Array | null;
  /** WGS84 coordinates [lon0, lat0, lon1, lat1, ...] per vertex (if georeferenced) */
  wgs84Coords: Float64Array | null;
  /** Original 0..1 normalized DEM UVs for reverting back to Elevation Colors or stretched draping */
  defaultUvs: Float32Array;
  wkid?: number;
  isGeoreferenced: boolean;
  bbox: [number, number, number, number] | null;
}

/**
 * Inspect a TIFF binary header to determine whether it is an RGB/RGBA color image
 * (orthophoto / aerial texture) or a single-band / floating-point elevation DEM.
 */
export async function inspectTiffKind(bytes: Uint8Array): Promise<'dem' | 'rgb'> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const tiff = await fromArrayBuffer(copy.buffer);
  const image = await tiff.getImage();
  const samplesPerPixel = image.getSamplesPerPixel();
  const fileDir = image.fileDirectory as unknown as Record<string, unknown>;
  const sampleFormatRaw = fileDir.SampleFormat;
  const firstSampleFormat = Array.isArray(sampleFormatRaw)
    ? Number(sampleFormatRaw[0])
    : typeof sampleFormatRaw === 'number'
      ? sampleFormatRaw
      : 1;
  const photometric =
    typeof fileDir.PhotometricInterpretation === 'number'
      ? fileDir.PhotometricInterpretation
      : 1;

  // Floating-point rasters (SampleFormat === 3) are elevation/scientific data, not RGB photos
  if (firstSampleFormat === 3) return 'dem';

  // 3+ band integer rasters (RGB / RGBA) or explicit RGB (2) / Palette (3) / YCbCr (6) photometric
  if (samplesPerPixel >= 3 || photometric === 2 || photometric === 3 || photometric === 6) {
    return 'rgb';
  }

  return 'dem';
}

const ELEVATION_COLOR_STOPS: { t: number; rgb: [number, number, number] }[] = [
  { t: 0.0, rgb: [0.18, 0.37, 0.33] }, // Deep valley teal-green
  { t: 0.2, rgb: [0.31, 0.49, 0.33] }, // Lowland meadow green
  { t: 0.42, rgb: [0.61, 0.65, 0.41] }, // Foothill olive-ochre
  { t: 0.64, rgb: [0.76, 0.6, 0.42] }, // Upland warm sandstone
  { t: 0.84, rgb: [0.63, 0.53, 0.48] }, // Alpine ridge rock
  { t: 1.0, rgb: [0.89, 0.92, 0.95] }, // Summit pale stone/snow
];

function sampleHypsometricColor(
  elevMeters: number,
  minElev: number,
  maxElev: number,
  contourStep: number,
): [number, number, number] {
  const span = Math.max(0.01, maxElev - minElev);
  const t = Math.max(0, Math.min(1, (elevMeters - minElev) / span));

  let r = ELEVATION_COLOR_STOPS[0].rgb[0];
  let g = ELEVATION_COLOR_STOPS[0].rgb[1];
  let b = ELEVATION_COLOR_STOPS[0].rgb[2];

  for (let i = 0; i < ELEVATION_COLOR_STOPS.length - 1; i++) {
    const a = ELEVATION_COLOR_STOPS[i];
    const c = ELEVATION_COLOR_STOPS[i + 1];
    if (t >= a.t && t <= c.t) {
      const f = (t - a.t) / Math.max(1e-6, c.t - a.t);
      r = a.rgb[0] + (c.rgb[0] - a.rgb[0]) * f;
      g = a.rgb[1] + (c.rgb[1] - a.rgb[1]) * f;
      b = a.rgb[2] + (c.rgb[2] - a.rgb[2]) * f;
      break;
    }
  }

  // Subtle topographic contour shading so elevation intervals read cleanly in 3D
  if (contourStep > 0) {
    const phase = Math.abs(((elevMeters % contourStep) + contourStep) % contourStep);
    const distToLine = Math.min(phase, contourStep - phase) / contourStep;
    if (distToLine < 0.045) {
      const shade = 0.86 + (distToLine / 0.045) * 0.14;
      r *= shade;
      g *= shade;
      b *= shade;
    }
  }

  return [r, g, b];
}

function chooseContourInterval(elevRangeMeters: number): number {
  if (elevRangeMeters <= 0.5) return 0;
  const raw = elevRangeMeters / 14;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  if (norm < 1.5) return mag;
  if (norm < 3.5) return 2 * mag;
  if (norm < 7.5) return 5 * mag;
  return 10 * mag;
}

function linearUnitCodeToMeters(code: unknown): { scale: number; label: string } | null {
  if (typeof code !== 'number') return null;
  if (code === 9001) return { scale: 1.0, label: 'm' };
  if (code === 9002) return { scale: 0.3048, label: 'ft' };
  if (code === 9003) return { scale: US_SURVEY_FOOT_TO_METERS, label: 'ftUS' };
  return null;
}

function isValidDemValue(val: number, noData: number | null): boolean {
  if (!Number.isFinite(val)) return false;
  if (Math.abs(val) > 1e7) return false; // Filters unlabelled Float32 -3.4e38 NoData sentinels
  if (val < -12000 || val > 100000) return false;
  if (noData !== null && Number.isFinite(noData)) {
    const tol = Math.max(1e-4, Math.abs(noData) * 1e-5);
    if (Math.abs(val - noData) <= tol) return false;
  }
  return true;
}

/**
 * Parse a GeoTIFF / Elevation DEM (.tif / .tiff) file into a georeferenced 3D Three.js terrain mesh.
 * Supports Float32, Float64, Int16, UInt16, Int32, UInt8 rasters, LZW/Deflate/PackBits/Predictor
 * compression, GDAL_NODATA masking, and WGS84 / UTM / US State Plane / Web Mercator GeoKeys.
 */
export async function parseDemTiffFile(
  fileName: string,
  bytes: Uint8Array,
  existingWorldOrigin: GeoPoint | null,
): Promise<{ result: ParsedModelResult; suggestedOrigin: GeoPoint }> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);

  const tiff = await fromArrayBuffer(copy.buffer);
  const image = await tiff.getImage();

  const srcWidth = image.getWidth();
  const srcHeight = image.getHeight();
  if (srcWidth < 2 || srcHeight < 2) {
    throw new Error('TIFF raster must be at least 2×2 pixels to build a 3D terrain surface.');
  }

  const samplesPerPixel = image.getSamplesPerPixel();
  const geoKeys = ((image.getGeoKeys() as Record<string, unknown> | null) ?? {});
  const noDataVal = image.getGDALNoData();

  let bbox: [number, number, number, number] | null = null;
  try {
    const rawBbox = image.getBoundingBox();
    if (
      Array.isArray(rawBbox) &&
      rawBbox.length === 4 &&
      rawBbox.every((n) => Number.isFinite(n)) &&
      rawBbox[2] > rawBbox[0] &&
      rawBbox[3] > rawBbox[1]
    ) {
      bbox = [rawBbox[0], rawBbox[1], rawBbox[2], rawBbox[3]];
    }
  } catch {
    bbox = null;
  }

  const projectedWkid =
    typeof geoKeys.ProjectedCSTypeGeoKey === 'number' &&
    geoKeys.ProjectedCSTypeGeoKey > 0 &&
    geoKeys.ProjectedCSTypeGeoKey !== 32767
      ? geoKeys.ProjectedCSTypeGeoKey
      : undefined;
  const geographicWkid =
    typeof geoKeys.GeographicTypeGeoKey === 'number' &&
    geoKeys.GeographicTypeGeoKey > 0 &&
    geoKeys.GeographicTypeGeoKey !== 32767
      ? geoKeys.GeographicTypeGeoKey
      : undefined;
  const verticalWkid =
    typeof geoKeys.VerticalCSTypeGeoKey === 'number' &&
    geoKeys.VerticalCSTypeGeoKey > 0 &&
    geoKeys.VerticalCSTypeGeoKey !== 32767
      ? geoKeys.VerticalCSTypeGeoKey
      : undefined;

  const explicitVertUnit = linearUnitCodeToMeters(geoKeys.VerticalUnitsGeoKey);
  const explicitHorizUnit = linearUnitCodeToMeters(geoKeys.ProjLinearUnitsGeoKey);

  const wkid = projectedWkid ?? geographicWkid ?? (bbox ? 4326 : undefined);
  const crs = createI3sCrsConverter({
    wkid: wkid ?? 4326,
    vcsWkid: verticalWkid,
  });

  const verticalScale = explicitVertUnit?.scale ?? crs.verticalUnitToMeters;
  const verticalUnitLabel = explicitVertUnit?.label ?? crs.verticalUnitLabel;
  const horizScale = explicitHorizUnit?.scale ?? crs.horizontalUnitToMeters;

  // Determine responsive mesh resolution while preserving aspect ratio
  const maxDim = Math.max(srcWidth, srcHeight);
  const scale = maxDim > MAX_DEM_GRID_DIM ? MAX_DEM_GRID_DIM / maxDim : 1;
  const gridW = Math.max(2, Math.round(srcWidth * scale));
  const gridH = Math.max(2, Math.round(srcHeight * scale));

  // Read elevation band (band 0) using nearest resampling so GDAL_NODATA edges never smear
  const rasters = await image.readRasters({
    samples: [0],
    width: gridW,
    height: gridH,
    resampleMethod: 'nearest',
    interleave: false,
  });

  const band0 = rasters[0] as ArrayLike<number> | undefined;
  if (!band0 || band0.length < gridW * gridH) {
    throw new Error('Could not decode elevation band from TIFF file.');
  }

  const totalCells = gridW * gridH;
  const elevMeters = new Float64Array(totalCells);
  const validMask = new Uint8Array(totalCells);

  let validCount = 0;
  let minElevM = Infinity;
  let maxElevM = -Infinity;
  let sumElevM = 0;

  for (let i = 0; i < totalCells; i++) {
    const raw = Number(band0[i]);
    if (isValidDemValue(raw, noDataVal)) {
      const m = raw * verticalScale;
      elevMeters[i] = m;
      validMask[i] = 1;
      validCount++;
      sumElevM += m;
      if (m < minElevM) minElevM = m;
      if (m > maxElevM) maxElevM = m;
    }
  }

  if (validCount < 4) {
    throw new Error(
      'No valid elevation samples were found in this TIFF file (all pixels matched NoData or out-of-range values).',
    );
  }

  const meanElevM = sumElevM / validCount;

  // Determine whether we have true WGS84 georeferencing or local Cartesian fallback
  let isGeoreferenced = false;
  let suggestedOrigin: GeoPoint = existingWorldOrigin
    ? { ...existingWorldOrigin }
    : { lat: 0, lon: 0, alt: meanElevM };

  if (bbox && !crs.isLocalCartesian) {
    const centerX = (bbox[0] + bbox[2]) * 0.5;
    const centerY = (bbox[1] + bbox[3]) * 0.5;
    const probe = crs.toWgs84(centerX, centerY, 0);
    if (
      Number.isFinite(probe.lat) &&
      Number.isFinite(probe.lon) &&
      Math.abs(probe.lat) <= 90 &&
      Math.abs(probe.lon) <= 180 &&
      !(crs.isGeographic && (Math.abs(bbox[0]) > 360 || Math.abs(bbox[1]) > 90.5))
    ) {
      isGeoreferenced = true;
      const demCenterGeo: GeoPoint = {
        lat: probe.lat,
        lon: probe.lon,
        alt: meanElevM,
      };
      suggestedOrigin = existingWorldOrigin ?? demCenterGeo;
    }
  }

  const anchorOrigin = suggestedOrigin;

  // Build compacted vertex list (only valid DEM cells) + index map for clean NoData hole masking
  const cellToVertex = new Int32Array(totalCells);
  cellToVertex.fill(-1);

  const positions = new Float32Array(validCount * 3);
  const colors = new Float32Array(validCount * 3);
  const uvs = new Float32Array(validCount * 2);
  const defaultUvs = new Float32Array(validCount * 2);
  const nativeCoords = bbox ? new Float64Array(validCount * 2) : null;
  const wgs84Coords = isGeoreferenced && bbox ? new Float64Array(validCount * 2) : null;

  const contourStep = chooseContourInterval(maxElevM - minElevM);
  const bounds = createEmptyBounds();

  const centerBboxX = bbox ? (bbox[0] + bbox[2]) * 0.5 : 0;
  const centerBboxY = bbox ? (bbox[1] + bbox[3]) * 0.5 : 0;
  const spanBboxX = bbox ? bbox[2] - bbox[0] : srcWidth;
  const spanBboxY = bbox ? bbox[3] - bbox[1] : srcHeight;
  const fallbackOriginAlt = existingWorldOrigin ? existingWorldOrigin.alt : meanElevM;

  let vIdx = 0;
  for (let row = 0; row < gridH; row++) {
    const vFrac = row / (gridH - 1);
    for (let col = 0; col < gridW; col++) {
      const cellIdx = row * gridW + col;
      if (!validMask[cellIdx]) continue;

      const uFrac = col / (gridW - 1);
      const zElevM = elevMeters[cellIdx];

      let lx: number;
      let ly: number;
      let lz: number;

      if (isGeoreferenced && bbox) {
        const gx = bbox[0] + uFrac * spanBboxX;
        const gy = bbox[3] - vFrac * spanBboxY; // Row 0 = North (maxY)
        const geo = crs.toWgs84(gx, gy, 0);
        geo.alt = zElevM;
        const enu = wgs84ToLocalEnu(geo, anchorOrigin);
        lx = enu.x;
        ly = enu.y;
        lz = enu.z;
        if (nativeCoords) {
          nativeCoords[vIdx * 2] = gx;
          nativeCoords[vIdx * 2 + 1] = gy;
        }
        if (wgs84Coords) {
          wgs84Coords[vIdx * 2] = geo.lon;
          wgs84Coords[vIdx * 2 + 1] = geo.lat;
        }
        // Sample bounds on outer perimeter or periodically for speed
        if (
          row === 0 ||
          row === gridH - 1 ||
          col === 0 ||
          col === gridW - 1 ||
          (row % 8 === 0 && col % 8 === 0)
        ) {
          expandBounds(bounds, geo);
        }
      } else if (bbox) {
        const gx = bbox[0] + uFrac * spanBboxX;
        const gy = bbox[3] - vFrac * spanBboxY;
        lx = (gx - centerBboxX) * horizScale;
        lz = -(gy - centerBboxY) * horizScale;
        ly = zElevM - fallbackOriginAlt;
        if (nativeCoords) {
          nativeCoords[vIdx * 2] = gx;
          nativeCoords[vIdx * 2 + 1] = gy;
        }
      } else {
        lx = (uFrac - 0.5) * srcWidth;
        lz = (vFrac - 0.5) * srcHeight;
        ly = zElevM - fallbackOriginAlt;
      }

      cellToVertex[cellIdx] = vIdx;
      const pOff = vIdx * 3;
      positions[pOff] = lx;
      positions[pOff + 1] = ly;
      positions[pOff + 2] = lz;

      const [r, g, b] = sampleHypsometricColor(zElevM, minElevM, maxElevM, contourStep);
      colors[pOff] = r;
      colors[pOff + 1] = g;
      colors[pOff + 2] = b;

      uvs[vIdx * 2] = uFrac;
      uvs[vIdx * 2 + 1] = 1 - vFrac;
      defaultUvs[vIdx * 2] = uFrac;
      defaultUvs[vIdx * 2 + 1] = 1 - vFrac;

      vIdx++;
    }
  }

  // Emit triangles only where all 3 corners are valid (cleanly clips NoData borders/holes)
  const indices: number[] = [];
  for (let row = 0; row < gridH - 1; row++) {
    const rowOff = row * gridW;
    const nextRowOff = (row + 1) * gridW;
    for (let col = 0; col < gridW - 1; col++) {
      const a = cellToVertex[rowOff + col]; // Top-left (NW)
      const b = cellToVertex[rowOff + col + 1]; // Top-right (NE)
      const c = cellToVertex[nextRowOff + col]; // Bottom-left (SW)
      const d = cellToVertex[nextRowOff + col + 1]; // Bottom-right (SE)

      if (a >= 0 && b >= 0 && c >= 0 && d >= 0) {
        // Counter-clockwise winding facing +Y (Up)
        indices.push(a, c, b);
        indices.push(b, c, d);
      } else if (a >= 0 && c >= 0 && d >= 0) {
        indices.push(a, c, d);
      } else if (a >= 0 && b >= 0 && d >= 0) {
        indices.push(a, d, b);
      } else if (a >= 0 && c >= 0 && b >= 0) {
        indices.push(a, c, b);
      } else if (b >= 0 && c >= 0 && d >= 0) {
        indices.push(b, c, d);
      }
    }
  }

  if (indices.length < 3) {
    throw new Error('Could not build terrain triangles from this TIFF (too few contiguous valid pixels).');
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });

  // Preserve full PBR lighting & shadows while allowing untinted RGB/RGBA orthophoto draping
  // inside [0..1] UVs and seamless fallback to hypsometric elevation color outside image bounds.
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <map_fragment>', '')
      .replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        #ifdef USE_MAP
          if (vMapUv.x >= 0.0 && vMapUv.x <= 1.0 && vMapUv.y >= 0.0 && vMapUv.y <= 1.0) {
            vec4 drapedSample = texture2D( map, vMapUv );
            diffuseColor.rgb = mix( diffuseColor.rgb, drapedSample.rgb, drapedSample.a );
          }
        #endif
        `,
      );
  };
  material.customProgramCacheKey = () => 'terraview-dem-drape-v1';

  const cleanName = fileName.replace(/\.(tiff|tif)$/i, '');
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = cleanName;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.layerName = cleanName;
  const demSpatialData: DemSpatialData = {
    vertexCount: validCount,
    nativeCoords,
    wgs84Coords,
    defaultUvs,
    wkid,
    isGeoreferenced,
    bbox,
  };
  mesh.userData.demSpatialData = demSpatialData;

  const group = new THREE.Group();
  group.name = cleanName;
  group.add(mesh);

  // Ensure bounds are always populated (even for non-georeferenced DEMs)
  if (!Number.isFinite(bounds.minLat) && geometry.boundingBox) {
    const bb = geometry.boundingBox;
    expandBounds(bounds, localEnuToWgs84({ x: bb.min.x, y: bb.min.y, z: bb.min.z }, anchorOrigin));
    expandBounds(bounds, localEnuToWgs84({ x: bb.max.x, y: bb.max.y, z: bb.max.z }, anchorOrigin));
  }
  bounds.minAlt = minElevM;
  bounds.maxAlt = maxElevM;

  const spatialRef = isGeoreferenced
    ? crs.info
    : wkid
      ? getSpatialReferenceInfo(wkid, verticalWkid)
      : { wkid: 0, name: 'Local Raster Grid (Unreferenced TIFF)' };

  const noteParts = [
    `DEM ${srcWidth}×${srcHeight} px`,
    `Elev ${minElevM.toFixed(1)}–${maxElevM.toFixed(1)} m (${verticalUnitLabel})`,
  ];
  if (samplesPerPixel > 1) {
    noteParts.push(`Band 1 of ${samplesPerPixel}`);
  }
  if (!isGeoreferenced) {
    noteParts.push('No supported GeoTIFF CRS found — centered in local meters');
  }

  const meta: ModelLayerMeta = {
    id: `dem-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: cleanName,
    format: 'tif',
    visible: true,
    opacity: 1,
    verticalOffset: 0,
    wireframe: false,
    origin: { ...anchorOrigin },
    spatialReference: spatialRef,
    bounds,
    stats: {
      nodeCount: 1,
      meshCount: 1,
      triangleCount: Math.floor(indices.length / 3),
      vertexCount: validCount,
      fileSizeBytes: bytes.byteLength,
      textured: false,
    },
    notes: noteParts.join(' · '),
    diagnostics: `Source ${srcWidth}×${srcHeight} → Mesh ${gridW}×${gridH} · CRS: ${spatialRef.name} · Z-Unit: ${verticalUnitLabel}${noDataVal !== null ? ` · NoData: ${noDataVal}` : ''}`,
  };

  return {
    result: { meta, group },
    suggestedOrigin: anchorOrigin,
  };
}
