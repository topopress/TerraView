import { useMemo, useState } from 'react';
import type {
  ActiveCrsConfig,
  ElevationProfileData,
  ElevationUnit,
  ProfilePointAnnotation,
  ProfileSamplePoint,
} from '../types/geospatial';
import {
  formatDistance,
  formatElevation,
  formatLat,
  formatLon,
  wgs84ToStatePlane,
} from '../geospatial/geoMath';

interface ProfileChartProps {
  profile: ElevationProfileData;
  unit: ElevationUnit;
  activeCrs?: ActiveCrsConfig;
  annotations?: ProfilePointAnnotation[];
  highlightedPointId?: string | null;
  onHoverSample: (sample: ProfileSamplePoint | null) => void;
  onPlacePoint?: (sample: ProfileSamplePoint) => void;
  onSelectPoint?: (id: string) => void;
  onHoverPoint?: (id: string | null) => void;
}

const VB_W = 860;
const VB_H = 160;
const PAD_L = 62;
const PAD_R = 16;
const PAD_T = 26;
const PAD_B = 24;
const PLOT_W = VB_W - PAD_L - PAD_R;
const PLOT_H = VB_H - PAD_T - PAD_B;

export function ProfileChart({
  profile,
  unit,
  activeCrs,
  annotations = [],
  highlightedPointId = null,
  onHoverSample,
  onPlacePoint,
  onSelectPoint,
  onHoverPoint,
}: ProfileChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const chart = useMemo(() => {
    const samples = profile.samples;
    const maxDist = Math.max(0.01, profile.horizontalLength);
    const minZ = profile.minElevation;
    const maxZ = profile.maxElevation;
    const span = Math.max(0.5, maxZ - minZ);
    const pad = span * 0.14;
    const yMin = minZ - pad;
    const yMax = maxZ + pad;
    const yRange = Math.max(0.01, yMax - yMin);

    const mapX = (dist: number) => PAD_L + (dist / maxDist) * PLOT_W;
    const mapY = (elev: number) => PAD_T + PLOT_H - ((elev - yMin) / yRange) * PLOT_H;

    const linePts: string[] = [];
    for (const s of samples) {
      linePts.push(`${mapX(s.distance).toFixed(1)},${mapY(s.elevation).toFixed(1)}`);
    }

    const areaPath =
      samples.length >= 2
        ? `M ${mapX(samples[0].distance).toFixed(1)} ${(PAD_T + PLOT_H).toFixed(1)} L ${linePts.join(' L ')} L ${mapX(samples[samples.length - 1].distance).toFixed(1)} ${(PAD_T + PLOT_H).toFixed(1)} Z`
        : '';

    const yTicks = [yMin, yMin + yRange * 0.5, yMax];
    const xTicks = [0, maxDist * 0.25, maxDist * 0.5, maxDist * 0.75, maxDist];

    return {
      linePointsStr: linePts.join(' '),
      areaPath,
      yTicks,
      xTicks,
      mapX,
      mapY,
      maxDist,
    };
  }, [profile]);

  // Compute non-overlapping label positions for placed points on the SVG chart
  const placedLabels = useMemo(() => {
    const sorted = [...annotations].sort((a, b) => a.distance - b.distance);
    const placed: {
      pt: ProfilePointAnnotation;
      px: number;
      py: number;
      boxX: number;
      boxY: number;
      boxW: number;
      boxH: number;
      displayName: string;
    }[] = [];

    for (const pt of sorted) {
      const px = chart.mapX(pt.distance);
      const py = chart.mapY(pt.elevation);
      const rawName = pt.name.trim() || 'Point';
      const displayName = rawName.length > 18 ? `${rawName.slice(0, 17)}…` : rawName;
      const boxW = Math.max(36, displayName.length * 5.8 + 12);
      const boxH = 15;
      const boxX = Math.max(PAD_L + 2, Math.min(VB_W - PAD_R - boxW - 2, px - boxW / 2));

      // Try placing above point, staggering upward if colliding with a prior badge
      let boxY = Math.max(4, py - 24);
      for (let attempt = 0; attempt < 4; attempt++) {
        const overlaps = placed.some(
          (other) =>
            boxX < other.boxX + other.boxW + 4 &&
            boxX + boxW + 4 > other.boxX &&
            boxY < other.boxY + other.boxH + 2 &&
            boxY + boxH + 2 > other.boxY,
        );
        if (!overlaps) break;
        const candidateUp = boxY - (boxH + 3);
        if (candidateUp >= 3) {
          boxY = candidateUp;
        } else {
          // Place below curve if no room above
          boxY = Math.min(PAD_T + PLOT_H - boxH - 2, py + 10 + attempt * (boxH + 3));
        }
      }

      placed.push({ pt, px, py, boxX, boxY, boxW, boxH, displayName });
    }
    return placed;
  }, [annotations, chart]);

  const hoveredSample =
    hoverIdx !== null && profile.samples[hoverIdx] ? profile.samples[hoverIdx] : null;

  const getSampleFromPointer = (ev: React.PointerEvent<SVGSVGElement> | React.MouseEvent<SVGSVGElement>) => {
    const rect = ev.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || profile.samples.length === 0) return null;
    const svgX = ((ev.clientX - rect.left) / rect.width) * VB_W;
    const u = Math.max(0, Math.min(1, (svgX - PAD_L) / PLOT_W));
    const idx = Math.min(
      profile.samples.length - 1,
      Math.max(0, Math.round(u * (profile.samples.length - 1))),
    );
    return { idx, sample: profile.samples[idx] };
  };

  const handlePointerMove = (ev: React.PointerEvent<SVGSVGElement>) => {
    const hit = getSampleFromPointer(ev);
    if (!hit) return;
    setHoverIdx(hit.idx);
    onHoverSample(hit.sample);
  };

  const handlePointerLeave = () => {
    setHoverIdx(null);
    onHoverSample(null);
  };

  const handleChartClick = (ev: React.MouseEvent<SVGSVGElement>) => {
    if (!onPlacePoint) return;
    const hit = getSampleFromPointer(ev);
    if (!hit) return;
    onPlacePoint(hit.sample);
  };

  return (
    <div className="flex flex-col gap-1.5">
      {/* Live Hover / Engineering Metrics Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums px-1">
        {hoveredSample ? (
          <div className="flex items-center gap-2.5 text-slate-200 flex-wrap">
            <span className="text-amber-300 font-semibold">
              Sta {formatDistance(hoveredSample.distance, unit)}
            </span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="text-teal-300">
              Elev {formatElevation(hoveredSample.elevation, unit)}
            </span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="text-slate-300">
              Slope {hoveredSample.slopePercent >= 0 ? '+' : ''}
              {hoveredSample.slopePercent.toFixed(1)}%
            </span>
            <span className="text-slate-600 hidden sm:inline" aria-hidden="true">·</span>
            <span className="text-slate-400 hidden sm:inline">
              {(() => {
                if (activeCrs?.kind === 'stateplane') {
                  const sp = wgs84ToStatePlane(
                    hoveredSample.geo,
                    activeCrs.zoneId,
                    activeCrs.unit,
                  );
                  if (sp) {
                    const uTag = activeCrs.unit === 'us-ft' ? 'ftUS' : 'm';
                    return `E ${sp.easting.toLocaleString(undefined, { maximumFractionDigits: 2 })}, N ${sp.northing.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${uTag}`;
                  }
                }
                return `${formatLat(hoveredSample.geo.lat)}, ${formatLon(hoveredSample.geo.lon)}`;
              })()}
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-2.5 text-slate-300 flex-wrap">
            <span>2D {formatDistance(profile.horizontalLength, unit)}</span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span>3D {formatDistance(profile.surfaceLength, unit)}</span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="text-teal-300">
              {formatElevation(profile.minElevation, unit)} –{' '}
              {formatElevation(profile.maxElevation, unit)}
            </span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="text-amber-300">
              ΔZ {profile.netElevationChange >= 0 ? '+' : ''}
              {formatElevation(profile.netElevationChange, unit)}
            </span>
            <span className="text-slate-600 hidden sm:inline" aria-hidden="true">·</span>
            <span className="text-slate-400 hidden sm:inline">
              Max Slope {profile.maxSlopePercent.toFixed(1)}%
            </span>
          </div>
        )}
        <span className="text-[10px] text-slate-400 font-sans">
          Click chart to place a labeled point · Hover to inspect in 3D
        </span>
      </div>

      {/* Interactive SVG Elevation Profile */}
      <div className="w-full rounded-lg bg-[#0c1118] border border-slate-800/90 overflow-hidden">
        <svg
          viewBox={`0 0 ${VB_W} ${VB_H}`}
          className="w-full h-[140px] block cursor-crosshair select-none"
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          onClick={handleChartClick}
        >
          <defs>
            <linearGradient id="terraProfileFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2dd4bf" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#2dd4bf" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Horizontal Elevation Gridlines & Labels */}
          {chart.yTicks.map((val, i) => {
            const y = chart.mapY(val);
            return (
              <g key={i}>
                <line
                  x1={PAD_L}
                  y1={y}
                  x2={VB_W - PAD_R}
                  y2={y}
                  stroke="#1e293b"
                  strokeWidth={1}
                />
                <text
                  x={PAD_L - 6}
                  y={y + 3}
                  textAnchor="end"
                  fill="#94a3b8"
                  fontSize="9.5"
                  fontFamily="var(--font-mono), monospace"
                >
                  {formatElevation(val, unit)}
                </text>
              </g>
            );
          })}

          {/* Vertical Station Ticks */}
          {chart.xTicks.map((d, i) => {
            const x = chart.mapX(d);
            return (
              <g key={i}>
                <line
                  x1={x}
                  y1={PAD_T}
                  x2={x}
                  y2={PAD_T + PLOT_H}
                  stroke="#162031"
                  strokeWidth={1}
                />
                <text
                  x={x}
                  y={VB_H - 6}
                  textAnchor={i === 0 ? 'start' : i === chart.xTicks.length - 1 ? 'end' : 'middle'}
                  fill="#64748b"
                  fontSize="9.5"
                  fontFamily="var(--font-mono), monospace"
                >
                  {formatDistance(d, unit)}
                </text>
              </g>
            );
          })}

          {/* Shaded Area & Bold Surface Curve */}
          {chart.areaPath && <path d={chart.areaPath} fill="url(#terraProfileFill)" />}
          {chart.linePointsStr && (
            <polyline
              points={chart.linePointsStr}
              fill="none"
              stroke="#2dd4bf"
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}

          {/* Vertex Markers (A, B, C...) */}
          {profile.vertices.map((v) => {
            const vx = chart.mapX(v.distance);
            const vy = chart.mapY(v.elevation);
            return (
              <g key={v.label}>
                <line
                  x1={vx}
                  y1={PAD_T}
                  x2={vx}
                  y2={PAD_T + PLOT_H}
                  stroke="#38bdf8"
                  strokeOpacity="0.3"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                <circle cx={vx} cy={vy} r="2.8" fill="#38bdf8" stroke="#0c1118" strokeWidth="1" />
                <text
                  x={vx}
                  y={PAD_T - 5}
                  textAnchor="middle"
                  fill="#94a3b8"
                  fontSize="8.5"
                  fontWeight="600"
                  fontFamily="var(--font-mono), monospace"
                >
                  {v.label}
                </text>
              </g>
            );
          })}

          {/* Hover Crosshair & Highlight Dot */}
          {hoveredSample && (
            <g className="pointer-events-none">
              <line
                x1={chart.mapX(hoveredSample.distance)}
                y1={PAD_T}
                x2={chart.mapX(hoveredSample.distance)}
                y2={PAD_T + PLOT_H}
                stroke="#fde047"
                strokeOpacity="0.65"
                strokeWidth="1"
              />
              <circle
                cx={chart.mapX(hoveredSample.distance)}
                cy={chart.mapY(hoveredSample.elevation)}
                r="4"
                fill="#fde047"
                stroke="#0c1118"
                strokeWidth="1.5"
              />
            </g>
          )}

          {/* User-Placed Named Profile Point Markers & Labels */}
          {placedLabels.map(({ pt, px, py, boxX, boxY, boxW, boxH, displayName }) => {
            const isHi = highlightedPointId === pt.id;
            const anchorY = boxY + boxH < py ? boxY + boxH : boxY;
            const strokeColor = isHi ? '#fde047' : '#fb7185';
            const fillColor = isHi ? '#f43f5e' : '#181e2c';
            return (
              <g
                key={pt.id}
                className="cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectPoint?.(pt.id);
                }}
                onPointerEnter={() => onHoverPoint?.(pt.id)}
                onPointerLeave={() => onHoverPoint?.(null)}
              >
                <line
                  x1={px}
                  y1={py}
                  x2={Math.max(boxX + 4, Math.min(boxX + boxW - 4, px))}
                  y2={anchorY}
                  stroke={strokeColor}
                  strokeWidth={isHi ? 1.5 : 1}
                  strokeDasharray="2 2"
                />
                <circle
                  cx={px}
                  cy={py}
                  r={isHi ? 4.4 : 3.6}
                  fill={isHi ? '#fde047' : '#f43f5e'}
                  stroke="#0c1118"
                  strokeWidth="1.4"
                />
                <rect
                  x={boxX}
                  y={boxY}
                  width={boxW}
                  height={boxH}
                  rx={3}
                  fill={fillColor}
                  stroke={strokeColor}
                  strokeWidth={isHi ? 1.4 : 1}
                />
                <text
                  x={boxX + boxW / 2}
                  y={boxY + boxH / 2 + 3}
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="8.8"
                  fontWeight="600"
                  fontFamily="var(--font-sans), system-ui, sans-serif"
                >
                  {displayName}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
