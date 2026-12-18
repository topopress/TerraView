import { jsPDF } from 'jspdf';
import type { ActiveCrsConfig, ElevationProfileData, ElevationUnit } from '../types/geospatial';
import { formatLat, formatLon, wgs84ToStatePlane } from '../geospatial/geoMath';

const METERS_TO_FEET = 3.280839895013123;

export type ProfileExportTheme = 'light' | 'dark';

function niceStep(range: number, maxTicks: number): number {
  if (!Number.isFinite(range) || range <= 0) return 1;
  const rough = range / Math.max(2, maxTicks);
  const mag = Math.pow(10, Math.floor(Math.log10(rough)));
  const norm = rough / mag;
  let nice = 1;
  if (norm <= 1) nice = 1;
  else if (norm <= 2) nice = 2;
  else if (norm <= 2.5) nice = 2.5;
  else if (norm <= 5) nice = 5;
  else nice = 10;
  return nice * mag;
}

function fmtNum(val: number, decimals = 1): string {
  return val.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function sanitizeFilename(raw: string): string {
  return (
    raw
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 64) || 'Elevation_Profile'
  );
}

/**
 * Render a crisp, publication-grade 2200×1350 engineering elevation profile report onto an offscreen canvas.
 */
export function renderProfileReportCanvas(
  profile: ElevationProfileData,
  unit: ElevationUnit,
  theme: ProfileExportTheme = 'light',
  activeCrs?: ActiveCrsConfig,
): HTMLCanvasElement {
  const annotations = [...(profile.annotations ?? [])].sort((a, b) => a.distance - b.distance);
  const hasAnnotations = annotations.length > 0;
  const twoColTable = annotations.length > 8;
  const tableRows = twoColTable ? Math.ceil(annotations.length / 2) : annotations.length;
  const tableHeaderH = 42;
  const tableRowH = 38;
  const tableSectionH = hasAnnotations ? 46 + tableHeaderH + tableRows * tableRowH + 26 : 0;

  const W = 2200;
  const H = 1350 + tableSectionH;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context for profile export.');
  }

  const unitScale = unit === 'ft' ? METERS_TO_FEET : 1;
  const unitLabel = unit === 'ft' ? 'ft' : 'm';

  const palette =
    theme === 'light'
      ? {
          bg: '#ffffff',
          cardBg: '#f8fafc',
          border: '#cbd5e1',
          grid: '#e2e8f0',
          axis: '#475569',
          textPrimary: '#0f172a',
          textSecondary: '#475569',
          textMuted: '#64748b',
          line: '#0d9488',
          fillTop: 'rgba(13, 148, 136, 0.24)',
          fillBottom: 'rgba(13, 148, 136, 0.03)',
          vertexLine: 'rgba(14, 116, 144, 0.35)',
          peak: '#059669',
          low: '#d97706',
          accent: '#0284c7',
          callout: '#e11d48',
          calloutLine: 'rgba(225, 29, 72, 0.38)',
          calloutBg: '#fff1f2',
        }
      : {
          bg: '#0e141d',
          cardBg: '#151c27',
          border: '#334155',
          grid: '#1e293b',
          axis: '#94a3b8',
          textPrimary: '#f8fafc',
          textSecondary: '#cbd5e1',
          textMuted: '#94a3b8',
          line: '#2dd4bf',
          fillTop: 'rgba(45, 212, 191, 0.30)',
          fillBottom: 'rgba(45, 212, 191, 0.02)',
          vertexLine: 'rgba(56, 189, 248, 0.38)',
          peak: '#34d399',
          low: '#fbbf24',
          accent: '#38bdf8',
          callout: '#fb7185',
          calloutLine: 'rgba(251, 113, 133, 0.42)',
          calloutBg: '#1e1622',
        };

  // Background
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, W, H);

  // Outer engineering border frame
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 2;
  ctx.strokeRect(36, 36, W - 72, H - 72);

  // Header band
  const padX = 82;
  ctx.fillStyle = palette.textPrimary;
  ctx.font = '700 42px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.fillText(profile.title || '3D Elevation Profile', padX, 108);

  const dateStr = new Date().toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  ctx.fillStyle = palette.textMuted;
  ctx.font = '500 22px "JetBrains Mono", Consolas, monospace';
  const metaRight = `CRS: ${profile.crsName}  |  Units: ${unit === 'ft' ? 'US Feet' : 'Meters'}  |  ${dateStr}`;
  const metaW = ctx.measureText(metaRight).width;
  ctx.fillText(metaRight, W - padX - metaW, 102);

  // Start / End coordinates subtitle (State Plane E/N when active, otherwise WGS84 Lat/Lon)
  const startV = profile.vertices[0];
  const endV = profile.vertices[profile.vertices.length - 1];
  if (startV && endV) {
    ctx.fillStyle = palette.textSecondary;
    ctx.font = '500 20px "JetBrains Mono", Consolas, monospace';
    const formatVertexCoord = (v: typeof startV) => {
      if (activeCrs?.kind === 'stateplane') {
        const sp = wgs84ToStatePlane(v.geo, activeCrs.zoneId, activeCrs.unit);
        if (sp) {
          const spUnit = activeCrs.unit === 'us-ft' ? 'ftUS' : 'm';
          return `E ${fmtNum(sp.easting, 2)}, N ${fmtNum(sp.northing, 2)} ${spUnit} (Z ${fmtNum(v.elevation * unitScale, 2)} ${unitLabel})`;
        }
      }
      return `${formatLat(v.geo.lat)}, ${formatLon(v.geo.lon)} (${fmtNum(v.elevation * unitScale, 2)} ${unitLabel})`;
    };
    const coordLine = `Start (${startV.label}): ${formatVertexCoord(startV)}   →   End (${endV.label}): ${formatVertexCoord(endV)}`;
    ctx.fillText(coordLine, padX, 150);
  }

  // Divider below header
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, 174);
  ctx.lineTo(W - padX, 174);
  ctx.stroke();

  // Plot region
  const plotLeft = 185;
  const plotRight = W - 95;
  const plotTop = 225;
  const plotBottom = 1040;
  const plotW = plotRight - plotLeft;
  const plotH = plotBottom - plotTop;

  const maxDistU = Math.max(0.1, profile.horizontalLength * unitScale);
  const rawMinZ = profile.minElevation * unitScale;
  const rawMaxZ = profile.maxElevation * unitScale;
  const spanZ = Math.max(1, rawMaxZ - rawMinZ);
  const padZ = Math.max(spanZ * 0.14, 0.5);
  const yStep = niceStep(spanZ + padZ * 2, 6);
  const yMin = Math.floor((rawMinZ - padZ) / yStep) * yStep;
  const yMax = Math.ceil((rawMaxZ + padZ) / yStep) * yStep;
  const yRange = Math.max(0.01, yMax - yMin);

  const xStep = niceStep(maxDistU, 10);

  const mapX = (distMeters: number) => plotLeft + ((distMeters * unitScale) / maxDistU) * plotW;
  const mapY = (elevMeters: number) =>
    plotBottom - ((elevMeters * unitScale - yMin) / yRange) * plotH;

  // Subtle chart frame background
  ctx.fillStyle = palette.cardBg;
  ctx.fillRect(plotLeft, plotTop, plotW, plotH);

  // Horizontal gridlines & Y-axis labels (Elevation)
  ctx.font = '500 21px "JetBrains Mono", Consolas, monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let yVal = yMin; yVal <= yMax + yStep * 0.01; yVal += yStep) {
    const py = plotBottom - ((yVal - yMin) / yRange) * plotH;
    if (py < plotTop - 2 || py > plotBottom + 2) continue;

    ctx.strokeStyle = palette.grid;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(plotLeft, py);
    ctx.lineTo(plotRight, py);
    ctx.stroke();

    ctx.fillStyle = palette.textSecondary;
    ctx.fillText(`${fmtNum(yVal, yStep < 1 ? 2 : 1)} ${unitLabel}`, plotLeft - 18, py);
  }

  // Vertical gridlines & X-axis labels (Station Distance)
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (let xVal = 0; xVal <= maxDistU + xStep * 0.001; xVal += xStep) {
    const px = plotLeft + (xVal / maxDistU) * plotW;
    if (px > plotRight + 2) break;

    ctx.strokeStyle = palette.grid;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px, plotTop);
    ctx.lineTo(px, plotBottom);
    ctx.stroke();

    ctx.fillStyle = palette.textSecondary;
    ctx.fillText(`${fmtNum(xVal, xStep < 1 ? 1 : 0)} ${unitLabel}`, px, plotBottom + 16);
  }

  // Axis Titles
  ctx.fillStyle = palette.textPrimary;
  ctx.font = '600 23px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(`Horizontal Station Distance (${unitLabel})`, plotLeft + plotW / 2, plotBottom + 56);

  ctx.save();
  ctx.translate(68, plotTop + plotH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`Elevation (${unitLabel})`, 0, 0);
  ctx.restore();

  // Compute and display Vertical Exaggeration ratio of the rendered plot
  const horizUnitsPerPx = maxDistU / plotW;
  const vertUnitsPerPx = yRange / plotH;
  const plotVE = vertUnitsPerPx > 0 ? horizUnitsPerPx / vertUnitsPerPx : 1;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = palette.textMuted;
  ctx.font = '500 20px "JetBrains Mono", Consolas, monospace';
  ctx.fillText(
    `Chart Vertical Scale: ${plotVE.toFixed(2)}×  |  ${profile.samples.length} samples`,
    plotRight,
    plotTop - 12,
  );

  // Shaded area fill beneath elevation curve
  if (profile.samples.length >= 2) {
    const grad = ctx.createLinearGradient(0, plotTop, 0, plotBottom);
    grad.addColorStop(0, palette.fillTop);
    grad.addColorStop(1, palette.fillBottom);

    ctx.beginPath();
    const first = profile.samples[0];
    ctx.moveTo(mapX(first.distance), plotBottom);
    for (const s of profile.samples) {
      ctx.lineTo(mapX(s.distance), mapY(s.elevation));
    }
    const last = profile.samples[profile.samples.length - 1];
    ctx.lineTo(mapX(last.distance), plotBottom);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Bold elevation profile curve
    ctx.beginPath();
    profile.samples.forEach((s, idx) => {
      const x = mapX(s.distance);
      const y = mapY(s.elevation);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 4.5;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  // Vertex station vertical markers (A, B, C...)
  ctx.save();
  ctx.setLineDash([8, 6]);
  for (const v of profile.vertices) {
    const vx = mapX(v.distance);
    const vy = mapY(v.elevation);
    ctx.strokeStyle = palette.vertexLine;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(vx, plotTop);
    ctx.lineTo(vx, plotBottom);
    ctx.stroke();

    // Vertex dot & badge
    ctx.setLineDash([]);
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(vx, vy, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = palette.bg;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = palette.textPrimary;
    ctx.font = '700 21px "JetBrains Mono", Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(v.label, vx, plotTop + 28);
    ctx.setLineDash([8, 6]);
  }
  ctx.restore();

  // Highlight Peak (Max) and Low (Min) callouts and track occupied label rects for collision avoidance
  let maxSample = profile.samples[0];
  let minSample = profile.samples[0];
  for (const s of profile.samples) {
    if (s.elevation > maxSample.elevation) maxSample = s;
    if (s.elevation < minSample.elevation) minSample = s;
  }

  const occupiedBoxes: { x: number; y: number; w: number; h: number }[] = [];

  const drawCallout = (
    sample: typeof maxSample,
    label: string,
    color: string,
    above: boolean,
  ) => {
    if (!sample) return;
    const cx = mapX(sample.distance);
    const cy = mapY(sample.elevation);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = palette.bg;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    const text = `${label}: ${fmtNum(sample.elevation * unitScale, 2)} ${unitLabel}`;
    ctx.font = '600 20px "JetBrains Mono", Consolas, monospace';
    const tw = ctx.measureText(text).width + 20;
    const bx = Math.max(plotLeft + 8, Math.min(plotRight - tw - 8, cx - tw / 2));
    const by = above ? Math.max(plotTop + 36, cy - 46) : Math.min(plotBottom - 40, cy + 16);

    ctx.fillStyle = palette.bg;
    ctx.fillRect(bx, by, tw, 32);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8;
    ctx.strokeRect(bx, by, tw, 32);

    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, bx + 10, by + 16);
    occupiedBoxes.push({ x: bx, y: by, w: tw, h: 32 });
  };

  drawCallout(maxSample, 'MAX', palette.peak, true);
  if (Math.abs(maxSample.distance - minSample.distance) > profile.horizontalLength * 0.05) {
    drawCallout(minSample, 'MIN', palette.low, false);
  }

  // Draw User-Placed Named Profile Points with Leader Lines & Collision-Avoiding Label Callouts
  if (annotations.length > 0) {
    const rectsOverlap = (
      a: { x: number; y: number; w: number; h: number },
      b: { x: number; y: number; w: number; h: number },
    ) =>
      a.x < b.x + b.w + 10 &&
      a.x + a.w + 10 > b.x &&
      a.y < b.y + b.h + 8 &&
      a.y + a.h + 8 > b.y;

    annotations.forEach((pt, idx) => {
      const px = mapX(pt.distance);
      const py = mapY(pt.elevation);
      const pointName = pt.name.trim() || `Point ${idx + 1}`;
      const titleLine = `#${idx + 1}  ${pointName}`;
      const detailLine = `Sta ${fmtNum(pt.distance * unitScale, 1)} ${unitLabel} · Z ${fmtNum(pt.elevation * unitScale, 2)} ${unitLabel}`;

      // Subtle vertical drop line down to station axis
      ctx.save();
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = palette.calloutLine;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px, plotBottom);
      ctx.stroke();
      ctx.restore();

      // Measure label card dimensions
      ctx.font = '700 20px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
      const titleW = ctx.measureText(titleLine).width;
      ctx.font = '500 16px "JetBrains Mono", Consolas, monospace';
      const detailW = ctx.measureText(detailLine).width;

      const boxW = Math.min(420, Math.max(titleW, detailW) + 34);
      const boxH = 58;

      // Search candidate positions (above curve first, then below, then slight horizontal nudges)
      const xOffsets = [0, -60, 60, -130, 130, -210, 210];
      const yCandidates: number[] = [];
      for (let tier = 0; tier < 6; tier++) {
        yCandidates.push(py - 84 - tier * (boxH + 12));
      }
      for (let tier = 0; tier < 4; tier++) {
        yCandidates.push(py + 28 + tier * (boxH + 12));
      }

      let bestBox = {
        x: Math.max(plotLeft + 10, Math.min(plotRight - boxW - 10, px - boxW / 2)),
        y: Math.max(plotTop + 12, Math.min(plotBottom - boxH - 12, py - 84)),
        w: boxW,
        h: boxH,
      };
      let foundClean = false;

      for (const yRaw of yCandidates) {
        if (yRaw < plotTop + 10 || yRaw + boxH > plotBottom - 10) continue;
        for (const dx of xOffsets) {
          const xClamped = Math.max(
            plotLeft + 10,
            Math.min(plotRight - boxW - 10, px - boxW / 2 + dx),
          );
          const candidate = { x: xClamped, y: yRaw, w: boxW, h: boxH };
          if (!occupiedBoxes.some((b) => rectsOverlap(candidate, b))) {
            bestBox = candidate;
            foundClean = true;
            break;
          }
        }
        if (foundClean) break;
      }

      occupiedBoxes.push(bestBox);

      // Leader line from point on curve to the callout box
      const anchorX = Math.max(bestBox.x + 14, Math.min(bestBox.x + bestBox.w - 14, px));
      const anchorY = bestBox.y + bestBox.h < py ? bestBox.y + bestBox.h : bestBox.y;

      ctx.strokeStyle = palette.callout;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(px, py);
      if (Math.abs(anchorX - px) > 4) {
        const midY = py + (anchorY - py) * 0.55;
        ctx.lineTo(px, midY);
        ctx.lineTo(anchorX, anchorY);
      } else {
        ctx.lineTo(anchorX, anchorY);
      }
      ctx.stroke();

      // Prominent pin marker on the elevation curve
      ctx.fillStyle = palette.callout;
      ctx.beginPath();
      ctx.arc(px, py, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = palette.bg;
      ctx.lineWidth = 3;
      ctx.stroke();

      // Callout label card with left accent bar
      ctx.fillStyle = palette.calloutBg;
      ctx.fillRect(bestBox.x, bestBox.y, bestBox.w, bestBox.h);
      ctx.strokeStyle = palette.callout;
      ctx.lineWidth = 2;
      ctx.strokeRect(bestBox.x, bestBox.y, bestBox.w, bestBox.h);
      ctx.fillStyle = palette.callout;
      ctx.fillRect(bestBox.x, bestBox.y, 6, bestBox.h);

      // Point Name
      ctx.fillStyle = palette.textPrimary;
      ctx.font = '700 20px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(titleLine, bestBox.x + 16, bestBox.y + 8, bestBox.w - 24);

      // Station & Elevation sub-line
      ctx.fillStyle = palette.textSecondary;
      ctx.font = '500 16px "JetBrains Mono", Consolas, monospace';
      ctx.textBaseline = 'bottom';
      ctx.fillText(detailLine, bestBox.x + 16, bestBox.y + bestBox.h - 8, bestBox.w - 24);
    });
  }

  // Crisp plot axis outline
  ctx.strokeStyle = palette.axis;
  ctx.lineWidth = 2;
  ctx.strokeRect(plotLeft, plotTop, plotW, plotH);

  // Engineering Summary Metrics Cards Footer
  const statsY = 1148;
  const statsH = 128;
  const stats = [
    {
      label: 'HORIZONTAL LENGTH',
      value: `${fmtNum(profile.horizontalLength * unitScale, 2)} ${unitLabel}`,
    },
    {
      label: '3D SURFACE LENGTH',
      value: `${fmtNum(profile.surfaceLength * unitScale, 2)} ${unitLabel}`,
    },
    {
      label: 'ELEVATION RANGE',
      value: `${fmtNum(profile.minElevation * unitScale, 1)} – ${fmtNum(profile.maxElevation * unitScale, 1)} ${unitLabel}`,
    },
    {
      label: 'NET Δ ELEVATION',
      value: `${profile.netElevationChange >= 0 ? '+' : ''}${fmtNum(profile.netElevationChange * unitScale, 2)} ${unitLabel}`,
    },
    {
      label: 'CUMULATIVE GAIN / LOSS',
      value: `+${fmtNum(profile.elevationGain * unitScale, 1)} / -${fmtNum(profile.elevationLoss * unitScale, 1)} ${unitLabel}`,
    },
    {
      label: 'MAX / AVG SLOPE',
      value: `${profile.maxSlopePercent.toFixed(1)}% / ${profile.avgSlopePercent.toFixed(1)}%`,
    },
  ];

  const cardGap = 18;
  const totalCardArea = W - padX * 2;
  const cardW = (totalCardArea - cardGap * (stats.length - 1)) / stats.length;

  stats.forEach((st, i) => {
    const cx = padX + i * (cardW + cardGap);
    ctx.fillStyle = palette.cardBg;
    ctx.fillRect(cx, statsY, cardW, statsH);
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(cx, statsY, cardW, statsH);

    ctx.fillStyle = palette.textMuted;
    ctx.font = '600 16px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(st.label, cx + 18, statsY + 22);

    ctx.fillStyle = palette.textPrimary;
    ctx.font = '700 24px "JetBrains Mono", Consolas, monospace';
    ctx.textBaseline = 'bottom';
    ctx.fillText(st.value, cx + 18, statsY + statsH - 24);
  });

  // Labeled Profile Points Schedule Table (when user-placed named points exist)
  if (hasAnnotations) {
    const tableTop = statsY + statsH + 28;
    ctx.fillStyle = palette.textPrimary;
    ctx.font = '700 20px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(`LABELED PROFILE POINTS (${annotations.length})`, padX, tableTop);

    const colGap = 24;
    const cols = twoColTable ? 2 : 1;
    const tableW = cols === 2 ? (totalCardArea - colGap) / 2 : totalCardArea;
    const gridTop = tableTop + 34;

    const formatPtCoord = (geo: typeof annotations[number]['geo']) => {
      if (activeCrs?.kind === 'stateplane') {
        const sp = wgs84ToStatePlane(geo, activeCrs.zoneId, activeCrs.unit);
        if (sp) {
          const spU = activeCrs.unit === 'us-ft' ? 'ftUS' : 'm';
          return `E ${fmtNum(sp.easting, 2)}, N ${fmtNum(sp.northing, 2)} ${spU}`;
        }
      }
      return `${formatLat(geo.lat)}, ${formatLon(geo.lon)}`;
    };

    for (let colIdx = 0; colIdx < cols; colIdx++) {
      const startIdx = colIdx * tableRows;
      const slice = annotations.slice(startIdx, startIdx + tableRows);
      if (slice.length === 0) continue;

      const x0 = padX + colIdx * (tableW + colGap);
      const totalH = tableHeaderH + slice.length * tableRowH;

      // Table frame
      ctx.fillStyle = palette.cardBg;
      ctx.fillRect(x0, gridTop, tableW, tableHeaderH);
      ctx.strokeStyle = palette.border;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x0, gridTop, tableW, totalH);

      const cIdx = x0 + 16;
      const cName = x0 + 74;
      const cSta = x0 + (cols === 2 ? 320 : 580);
      const cElev = x0 + (cols === 2 ? 495 : 830);
      const cCoord = x0 + (cols === 2 ? 670 : 1090);

      // Header row labels
      ctx.fillStyle = palette.textMuted;
      ctx.font = '700 15px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const hy = gridTop + tableHeaderH / 2;
      ctx.fillText('#', cIdx, hy);
      ctx.fillText('POINT NAME', cName, hy);
      ctx.fillText(`STATION (${unitLabel})`, cSta, hy);
      ctx.fillText(`ELEVATION (${unitLabel})`, cElev, hy);
      ctx.fillText(activeCrs?.kind === 'stateplane' ? 'STATE PLANE (E, N)' : 'WGS84 (LAT, LON)', cCoord, hy);

      // Data rows
      slice.forEach((pt, r) => {
        const globalIdx = startIdx + r;
        const ry = gridTop + tableHeaderH + r * tableRowH;
        const cy = ry + tableRowH / 2;

        ctx.strokeStyle = palette.grid;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x0, ry);
        ctx.lineTo(x0 + tableW, ry);
        ctx.stroke();

        ctx.fillStyle = palette.callout;
        ctx.font = '700 17px "JetBrains Mono", Consolas, monospace';
        ctx.fillText(`#${globalIdx + 1}`, cIdx, cy);

        ctx.fillStyle = palette.textPrimary;
        ctx.font = '600 18px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
        ctx.fillText(pt.name.trim() || `Point ${globalIdx + 1}`, cName, cy, cSta - cName - 16);

        ctx.fillStyle = palette.textSecondary;
        ctx.font = '500 17px "JetBrains Mono", Consolas, monospace';
        ctx.fillText(`${fmtNum(pt.distance * unitScale, 2)} ${unitLabel}`, cSta, cy);
        ctx.fillText(`${fmtNum(pt.elevation * unitScale, 2)} ${unitLabel}`, cElev, cy);
        ctx.fillText(formatPtCoord(pt.geo), cCoord, cy, x0 + tableW - cCoord - 14);
      });
    }
  }

  return canvas;
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function exportProfileToImage(
  profile: ElevationProfileData,
  unit: ElevationUnit,
  format: 'png' | 'jpg',
  theme: ProfileExportTheme,
  activeCrs?: ActiveCrsConfig,
): Promise<string> {
  const canvas = renderProfileReportCanvas(profile, unit, theme, activeCrs);
  const mime = format === 'png' ? 'image/png' : 'image/jpeg';
  const quality = format === 'jpg' ? 0.95 : undefined;

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error(`Failed to encode ${format.toUpperCase()} image.`))),
      mime,
      quality,
    );
  });

  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `${sanitizeFilename(profile.title)}_${stamp}.${format}`;
  downloadBlob(blob, filename);
  return filename;
}

export function exportProfileToPdf(
  profile: ElevationProfileData,
  unit: ElevationUnit,
  theme: ProfileExportTheme,
  activeCrs?: ActiveCrsConfig,
): string {
  const canvas = renderProfileReportCanvas(profile, unit, theme, activeCrs);
  const imgData = canvas.toDataURL('image/png');

  // Landscape US Letter (11 x 8.5 in) fits 2200x1350 aspect cleanly with crisp margins
  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'in',
    format: 'letter',
    compress: true,
  });

  pdf.setProperties({
    title: profile.title || '3D Elevation Profile',
    subject: 'Georeferenced 3D Surface Elevation Profile',
    creator: 'TerraView',
  });

  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margin = 0.35;
  const maxW = pageW - margin * 2;
  const maxH = pageH - margin * 2;
  const imgAspect = canvas.width / canvas.height;

  let drawW = maxW;
  let drawH = drawW / imgAspect;
  if (drawH > maxH) {
    drawH = maxH;
    drawW = drawH * imgAspect;
  }

  const x = (pageW - drawW) / 2;
  const y = (pageH - drawH) / 2;

  if (theme === 'dark') {
    pdf.setFillColor(14, 20, 29);
    pdf.rect(0, 0, pageW, pageH, 'F');
  }

  pdf.addImage(imgData, 'PNG', x, y, drawW, drawH, undefined, 'FAST');

  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `${sanitizeFilename(profile.title)}_${stamp}.pdf`;
  pdf.save(filename);
  return filename;
}
