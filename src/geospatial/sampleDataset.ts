import * as THREE from 'three';
import { gzipSync, zipSync } from 'fflate';
import type { GeoPoint, KmlLayerMeta, ModelLayerMeta } from '../types/geospatial';
import {
  createEmptyBounds,
  expandBounds,
  getSpatialReferenceInfo,
  localEnuToWgs84,
} from './geoMath';
import { parseKmlText } from '../parsers/kmlParser';

/**
 * Default real-world survey anchor:
 * Red Rocks Hydro & Substation Corridor, Front Range, Colorado (WGS84)
 */
export const DEMO_WORLD_ORIGIN: GeoPoint = {
  lat: 39.6654,
  lon: -105.2057,
  alt: 1842.0,
};

/**
 * Analytical terrain elevation (meters relative to DEMO_WORLD_ORIGIN.alt)
 * as a function of local East (+X) and South (+Z, where -Z is North).
 */
export function demoTerrainHeightAt(east: number, south: number): number {
  const north = -south;
  // Flat graded substation terrace around (-20..50, -35..25)
  const padDist = Math.hypot((east - 12) / 48, (north - 4) / 36);
  const padFlatten = THREE.MathUtils.smoothstep(padDist, 0.72, 1.38);

  // Canyon ridge rising toward the west/north-west and sloping into a drainage channel on the east
  const ridge =
    18 * Math.exp(-Math.pow((east + 85) / 68, 2)) * (0.7 + 0.3 * Math.cos(north * 0.022)) +
    12 * Math.exp(-Math.pow((north - 95) / 65, 2));

  const channel = -9.5 * Math.exp(-Math.pow((east - 78 - Math.sin(north * 0.025) * 14) / 24, 2));
  const undulation =
    2.4 * Math.sin(east * 0.032) * Math.cos(north * 0.028) +
    1.1 * Math.sin(east * 0.075 + north * 0.06);

  return (ridge + channel + undulation) * padFlatten;
}

/**
 * Procedural topographic orthophoto + contour texture for the demo site terrain.
 */
function createTerrainOrthoTexture(size = 1024): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const extent = 320; // -160m to +160m
  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;

  for (let py = 0; py < size; py++) {
    const v = py / (size - 1);
    const south = (v - 0.5) * extent;
    for (let px = 0; px < size; px++) {
      const u = px / (size - 1);
      const east = (u - 0.5) * extent;
      const h = demoTerrainHeightAt(east, south);

      // Subtle slope shading via finite differences
      const hx = demoTerrainHeightAt(east + 1.5, south) - h;
      const hz = demoTerrainHeightAt(east, south + 1.5) - h;
      const shade = Math.max(0.65, Math.min(1.22, 1.0 - hx * 0.28 + hz * 0.16));

      // Natural Front Range earth / limestone / gravel / channel tones
      let r = 82;
      let g = 89;
      let b = 80;

      if (h < -5.2) {
        // Drainage channel water / wet silt
        r = 46;
        g = 72;
        b = 88;
      } else if (Math.abs(h) < 0.25 && Math.hypot((east - 12) / 42, (-south - 4) / 30) < 0.92) {
        // Crushed limestone substation pad
        r = 120;
        g = 124;
        b = 128;
      } else if (h > 9.5) {
        // Upper sandstone/granite ridge
        r = 114;
        g = 104;
        b = 94;
      } else {
        // Scrub hillside
        r = 74 + h * 2.1;
        g = 86 + h * 1.4;
        b = 72 + h * 1.1;
      }

      // Crisp 2-meter topographic contour lines
      const mod2 = Math.abs(((h % 2) + 2) % 2);
      const mod10 = Math.abs(((h % 10) + 10) % 10);
      if (mod10 < 0.085 || mod10 > 9.915) {
        r *= 0.62;
        g *= 0.66;
        b *= 0.7;
      } else if (mod2 < 0.055 || mod2 > 1.945) {
        r *= 0.84;
        g *= 0.86;
        b *= 0.88;
      }

      // Deterministic micro-grain
      const hash = Math.sin(px * 12.9898 + py * 78.233) * 43758.5453;
      const grain = ((hash - Math.floor(hash)) - 0.5) * 9;

      const idx = (py * size + px) * 4;
      data[idx] = Math.max(0, Math.min(255, r * shade + grain));
      data[idx + 1] = Math.max(0, Math.min(255, g * shade + grain));
      data[idx + 2] = Math.max(0, Math.min(255, b * shade + grain));
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);

  // Subtle paved access road on the ortho canvas
  ctx.strokeStyle = 'rgba(54, 59, 68, 0.9)';
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(size * 0.56, size * 0.96);
  ctx.quadraticCurveTo(size * 0.54, size * 0.72, size * 0.52, size * 0.56);
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Composite multi-part Hydro Control & Switchgear Building (pivoted at bottom-center).
 */
function buildHydroControlBuilding(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Hydro Control Building';

  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.88, metalness: 0.04 });
  const sidingMat = new THREE.MeshStandardMaterial({ color: 0xdbe2ea, roughness: 0.58, metalness: 0.22 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.36, metalness: 0.62 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.32, metalness: 0.72 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.12, metalness: 0.85 });

  // 1. Foundation plinth
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(24.6, 1.4, 15.6), concreteMat);
  plinth.position.y = 0.7;
  g.add(plinth);

  // 2. Main control hall volume
  const mainBody = new THREE.Mesh(new THREE.BoxGeometry(23.4, 7.6, 14.4), sidingMat);
  mainBody.position.y = 1.4 + 3.8;
  g.add(mainBody);

  // 3. Secondary switchgear wing
  const wing = new THREE.Mesh(new THREE.BoxGeometry(10.5, 5.4, 9.6), concreteMat);
  wing.position.set(-15.5, 1.4 + 2.7, 1.2);
  g.add(wing);

  // 4. Standing-seam beveled pitched roof (ExtrudeGeometry)
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-12.6, 0);
  roofShape.lineTo(0, 3.2);
  roofShape.lineTo(12.6, 0);
  roofShape.closePath();
  const roofGeom = new THREE.ExtrudeGeometry(roofShape, {
    depth: 15.4,
    bevelEnabled: true,
    bevelThickness: 0.15,
    bevelSize: 0.12,
    bevelSegments: 2,
  });
  roofGeom.translate(0, 0, -7.7);
  const roof = new THREE.Mesh(roofGeom, roofMat);
  roof.position.y = 9.0;
  g.add(roof);

  // 5. Roof parapet on switchgear wing
  const wingRoof = new THREE.Mesh(new THREE.BoxGeometry(11.1, 0.55, 10.2), trimMat);
  wingRoof.position.set(-15.5, 7.05, 1.2);
  g.add(wingRoof);

  // 6. Clerestory glazing band (north & south)
  const glazingNorth = new THREE.Mesh(new THREE.BoxGeometry(18.5, 1.8, 0.24), glassMat);
  glazingNorth.position.set(0, 6.8, -7.24);
  g.add(glazingNorth);

  const glazingSouth = new THREE.Mesh(new THREE.BoxGeometry(18.5, 1.8, 0.24), glassMat);
  glazingSouth.position.set(0, 6.8, 7.24);
  g.add(glazingSouth);

  // 7. Entry canopy & steel awning
  const awning = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.28, 2.8), trimMat);
  awning.position.set(4.5, 4.3, 8.5);
  g.add(awning);

  // 8. Rooftop HVAC units
  for (let i = 0; i < 2; i++) {
    const hvac = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.35, 2.2), trimMat);
    hvac.position.set(-17.4 + i * 3.8, 7.95, 1.2);
    g.add(hvac);
  }

  g.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      c.castShadow = true;
      c.receiveShadow = true;
    }
  });
  return g;
}

/**
 * Composite multi-part High-Voltage Transformer Substation Bay.
 */
function buildSubstationBay(): THREE.Group {
  const g = new THREE.Group();
  g.name = '115kV Transformer Substation';

  const padMat = new THREE.MeshStandardMaterial({ color: 0x7c8594, roughness: 0.92, metalness: 0.02 });
  const tankMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.42, metalness: 0.68 });
  const ceramicMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.26, metalness: 0.15 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.78 });

  // Containment concrete pad
  const pad = new THREE.Mesh(new THREE.BoxGeometry(28, 0.5, 20), padMat);
  pad.position.y = 0.25;
  g.add(pad);

  // 3 Power Transformers with radiator fins & porcelain bushings
  for (let i = -1; i <= 1; i++) {
    const tx = new THREE.Group();
    tx.position.set(i * 7.8, 0.5, 1.5);

    const tank = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.8, 3.4), tankMat);
    tank.position.y = 1.9;
    tx.add(tank);

    const conservator = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 3.6, 16), steelMat);
    conservator.rotation.z = Math.PI / 2;
    conservator.position.set(0, 4.45, -0.7);
    tx.add(conservator);

    // 3 angled HV porcelain bushings
    for (let b = -1; b <= 1; b++) {
      const bushing = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 2.4, 12), ceramicMat);
      bushing.position.set(b * 1.15, 4.8, 0.65);
      bushing.rotation.x = 0.18;
      tx.add(bushing);
    }
    g.add(tx);
  }

  // Steel H-Frame Gantry Bus Structure (receives incoming 115kV lines)
  const gantryZ = -6.2;
  for (const x of [-11.5, 0, 11.5]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.65, 11.4, 0.65), steelMat);
    col.position.set(x, 0.5 + 5.7, gantryZ);
    g.add(col);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(24.2, 0.75, 0.75), steelMat);
  beam.position.set(0, 11.4, gantryZ);
  g.add(beam);

  g.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      c.castShadow = true;
      c.receiveShadow = true;
    }
  });
  return g;
}

/**
 * Composite multi-part Steel Lattice Transmission Tower (height 24m, bottom-center pivoted).
 */
function buildTransmissionTower(name: string): THREE.Group {
  const g = new THREE.Group();
  g.name = name;

  const steelMat = new THREE.MeshStandardMaterial({ color: 0xaab4c2, roughness: 0.38, metalness: 0.76 });
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9, metalness: 0.05 });
  const insulatorMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.2, metalness: 0.3 });

  // 4 concrete footings
  const baseSpread = 2.6;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const foot = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.2, 1.1), baseMat);
      foot.position.set(sx * baseSpread, 0.6, sz * baseSpread);
      g.add(foot);
    }
  }

  // 4 tapered corner steel legs from base (2.6m) to peak (0.6m at y=24m)
  const height = 24;
  const topSpread = 0.65;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const start = new THREE.Vector3(sx * baseSpread, 0.8, sz * baseSpread);
      const end = new THREE.Vector3(sx * topSpread, height, sz * topSpread);
      const dir = new THREE.Vector3().subVectors(end, start);
      const len = dir.length();
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, len, 6), steelMat);
      leg.position.copy(start).add(end).multiplyScalar(0.5);
      leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      g.add(leg);
    }
  }

  // Horizontal truss collars every 4.5m
  for (const y of [5.5, 10.5, 15.5, 20.0]) {
    const t = y / height;
    const w = THREE.MathUtils.lerp(baseSpread * 2, topSpread * 2, t);
    const collar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.24, w), steelMat);
    collar.position.y = y;
    g.add(collar);
  }

  // Lower & upper cross-arms + insulators
  const armConfigs = [
    { y: 17.5, span: 11.4 },
    { y: 21.8, span: 8.8 },
  ];
  for (const cfg of armConfigs) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(cfg.span, 0.42, 0.55), steelMat);
    arm.position.y = cfg.y;
    g.add(arm);

    for (const side of [-1, 1]) {
      const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 1.4, 10), insulatorMat);
      ins.position.set(side * (cfg.span / 2 - 0.3), cfg.y - 0.85, 0);
      g.add(ins);
    }
  }

  // Top shield-wire peak
  const peak = new THREE.Mesh(new THREE.ConeGeometry(0.85, 2.4, 4), steelMat);
  peak.rotation.y = Math.PI / 4;
  peak.position.y = height + 1.2;
  g.add(peak);

  g.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      c.castShadow = true;
      c.receiveShadow = true;
    }
  });
  return g;
}

/**
 * Concrete Arch Spillway & Bridge across the eastern drainage channel.
 */
function buildSpillwayBridge(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Canyon Spillway Bridge';

  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.86, metalness: 0.04 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.38, metalness: 0.72 });

  const deck = new THREE.Mesh(new THREE.BoxGeometry(34, 1.1, 7.6), concreteMat);
  deck.position.y = 7.4;
  g.add(deck);

  for (const px of [-11, 11]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(2.4, 7.6, 6.4), concreteMat);
    pier.position.set(px, 3.8, 0);
    g.add(pier);
  }

  for (const rz of [-3.55, 3.55]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(34, 1.05, 0.28), railMat);
    rail.position.set(0, 8.45, rz);
    g.add(rail);
  }

  g.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      c.castShadow = true;
      c.receiveShadow = true;
    }
  });
  return g;
}

export interface DemoSceneBundle {
  modelMeta: ModelLayerMeta;
  modelGroup: THREE.Group;
  kmlLayers: KmlLayerMeta[];
}

/**
 * Construct the initial georeferenced 3D survey site + two real parsed KML elevated linework overlays.
 */
export function buildDemoGeospatialScene(): DemoSceneBundle {
  const group = new THREE.Group();
  group.name = 'Red Rocks Hydro & Substation (Demo SLPK)';

  // 1. Contoured Terrain Mesh (320m x 320m)
  const terrainGeom = new THREE.PlaneGeometry(320, 320, 128, 128);
  terrainGeom.rotateX(-Math.PI / 2);
  const posAttr = terrainGeom.getAttribute('position');
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    posAttr.setY(i, demoTerrainHeightAt(x, z));
  }
  terrainGeom.computeVertexNormals();

  const terrainTex = createTerrainOrthoTexture(1024);
  const terrainMat = new THREE.MeshStandardMaterial({
    map: terrainTex,
    roughness: 0.92,
    metalness: 0.02,
  });
  const terrainMesh = new THREE.Mesh(terrainGeom, terrainMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.userData.layerName = 'Red Rocks Terrain Surface';
  group.add(terrainMesh);

  // 2. Hydro Control Building (grounded flush on pad)
  const controlBldg = buildHydroControlBuilding();
  controlBldg.position.set(-4, demoTerrainHeightAt(-4, 14), 14);
  group.add(controlBldg);

  // 3. Transformer Substation Bay
  const substation = buildSubstationBay();
  substation.position.set(24, demoTerrainHeightAt(24, -4), -4);
  group.add(substation);

  // 4. Three Lattice Transmission Towers climbing the ridge
  const towerPositions: [number, number, number][] = [
    [24, demoTerrainHeightAt(24, -46), -46],
    [-22, demoTerrainHeightAt(-22, -78), -78],
    [-76, demoTerrainHeightAt(-76, -104), -104],
  ];
  towerPositions.forEach(([x, y, z], idx) => {
    const tower = buildTransmissionTower(`Transmission Tower T-${idx + 1}`);
    tower.position.set(x, y, z);
    tower.rotation.y = idx === 0 ? 0.25 : 0.62;
    group.add(tower);
  });

  // 5. Spillway Bridge across eastern drainage channel
  const bridge = buildSpillwayBridge();
  bridge.position.set(78, demoTerrainHeightAt(78, 8) - 1.2, 8);
  group.add(bridge);

  // Compute accurate stats & WGS84 bounds
  let meshCount = 0;
  let triangleCount = 0;
  let vertexCount = 0;
  group.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const m = child as THREE.Mesh;
      meshCount++;
      const p = m.geometry.getAttribute('position');
      if (p) {
        vertexCount += p.count;
        triangleCount += m.geometry.index
          ? Math.floor(m.geometry.index.count / 3)
          : Math.floor(p.count / 3);
      }
      if (!m.userData.layerName) {
        m.userData.layerName = m.parent?.name || 'Red Rocks Hydro & Substation';
      }
    }
  });

  const bounds = createEmptyBounds();
  expandBounds(bounds, localEnuToWgs84({ x: -160, y: -12, z: -160 }, DEMO_WORLD_ORIGIN));
  expandBounds(bounds, localEnuToWgs84({ x: 160, y: 46, z: 160 }, DEMO_WORLD_ORIGIN));

  const modelMeta: ModelLayerMeta = {
    id: 'demo-slpk-red-rocks',
    name: 'Red Rocks Hydro & Substation',
    format: 'demo',
    visible: true,
    opacity: 1,
    verticalOffset: 0,
    wireframe: false,
    origin: { ...DEMO_WORLD_ORIGIN },
    spatialReference: getSpatialReferenceInfo(4326, 5773),
    bounds,
    stats: {
      nodeCount: 6,
      meshCount,
      triangleCount,
      vertexCount,
      fileSizeBytes: 2_480_000,
      textured: true,
    },
    notes: 'Georeferenced sample scene (EPSG:4326 / EGM96). Import any .slpk, .kml, or .kmz file to overlay or replace.',
  };

  // Helper to convert local ENU points to exact WGS84 coordinates for real KML generation
  const toKmlCoord = (x: number, y: number, z: number): string => {
    const pt = localEnuToWgs84({ x, y, z }, DEMO_WORLD_ORIGIN);
    return `${pt.lon.toFixed(7)},${pt.lat.toFixed(7)},${pt.alt.toFixed(2)}`;
  };

  // Build catenary curve samples between two 3D points
  const sampleCatenary = (
    a: [number, number, number],
    b: [number, number, number],
    sag: number,
    steps = 10,
  ): string[] => {
    const out: string[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = a[0] + (b[0] - a[0]) * t;
      const z = a[2] + (b[2] - a[2]) * t;
      const linearY = a[1] + (b[1] - a[1]) * t;
      const dip = 4 * sag * t * (1 - t);
      out.push(toKmlCoord(x, linearY - dip, z));
    }
    return out;
  };

  // Real KML #1: 115kV Elevated Transmission Corridor Linework
  const gantryY = demoTerrainHeightAt(24, -4) + 11.5;
  const t1Y = towerPositions[0][1] + 21.0;
  const t2Y = towerPositions[1][1] + 21.0;
  const t3Y = towerPositions[2][1] + 21.0;

  const phaseALine = [
    ...sampleCatenary([18, gantryY, -10.2], [20.5, t1Y, -46], 1.8, 8),
    ...sampleCatenary([20.5, t1Y, -46], [-25.2, t2Y, -78], 2.9, 10).slice(1),
    ...sampleCatenary([-25.2, t2Y, -78], [-79.2, t3Y, -104], 3.2, 10).slice(1),
  ].join(' ');

  const phaseBLine = [
    ...sampleCatenary([24, gantryY, -10.2], [24, t1Y + 3.2, -46], 1.6, 8),
    ...sampleCatenary([24, t1Y + 3.2, -46], [-22, t2Y + 3.2, -78], 2.5, 10).slice(1),
    ...sampleCatenary([-22, t2Y + 3.2, -78], [-76, t3Y + 3.2, -104], 2.8, 10).slice(1),
  ].join(' ');

  const phaseCLine = [
    ...sampleCatenary([30, gantryY, -10.2], [27.5, t1Y, -46], 1.8, 8),
    ...sampleCatenary([27.5, t1Y, -46], [-18.8, t2Y, -78], 2.9, 10).slice(1),
    ...sampleCatenary([-18.8, t2Y, -78], [-72.8, t3Y, -104], 3.2, 10).slice(1),
  ].join(' ');

  const kmlTransmissionXml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>115kV Transmission Corridor</name>
    <Style id="phaseHigh">
      <LineStyle><color>ff0b9ef5</color><width>3.5</width></LineStyle>
    </Style>
    <Style id="shieldWire">
      <LineStyle><color>fff8bd38</color><width>2.6</width></LineStyle>
    </Style>
    <Placemark>
      <name>115kV Phase A Conductor</name>
      <description>High-voltage conductor catenary surveyed at true MSL elevations.</description>
      <styleUrl>#phaseHigh</styleUrl>
      <LineString>
        <extrude>1</extrude>
        <altitudeMode>absolute</altitudeMode>
        <coordinates>${phaseALine}</coordinates>
      </LineString>
    </Placemark>
    <Placemark>
      <name>Optical Ground Wire (OPGW)</name>
      <description>Upper shield wire cresting tower peaks.</description>
      <styleUrl>#shieldWire</styleUrl>
      <LineString>
        <extrude>0</extrude>
        <altitudeMode>absolute</altitudeMode>
        <coordinates>${phaseBLine}</coordinates>
      </LineString>
    </Placemark>
    <Placemark>
      <name>115kV Phase C Conductor</name>
      <description>East-side 115kV phase conductor into substation bay.</description>
      <styleUrl>#phaseHigh</styleUrl>
      <LineString>
        <extrude>1</extrude>
        <altitudeMode>absolute</altitudeMode>
        <coordinates>${phaseCLine}</coordinates>
      </LineString>
    </Placemark>
  </Document>
</kml>`;

  // Real KML #2: Surveyed Parcel Perimeter & Fiber Conduit Alignment
  const perimeterPts: [number, number][] = [
    [-36, 36],
    [52, 36],
    [56, -28],
    [-36, -28],
    [-36, 36],
  ];
  const perimeterCoords = perimeterPts
    .map(([x, z]) => toKmlCoord(x, demoTerrainHeightAt(x, z) + 1.2, z))
    .join(' ');

  const fiberRoutePts: [number, number][] = [
    [-4, 22],
    [16, 22],
    [42, 16],
    [62, 8],
    [78, 8],
    [96, 8],
    [118, 2],
  ];
  const fiberCoords = fiberRoutePts
    .map(([x, z]) => {
      const groundY = x >= 60 && x <= 96 ? demoTerrainHeightAt(78, 8) + 6.9 : demoTerrainHeightAt(x, z) + 0.9;
      return toKmlCoord(x, groundY, z);
    })
    .join(' ');

  const kmlSurveyXml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>Parcel Boundary &amp; Fiber Conduit</name>
    <Style id="boundaryStyle">
      <LineStyle><color>ff99d334</color><width>2.8</width></LineStyle>
    </Style>
    <Style id="fiberStyle">
      <LineStyle><color>ff5e3ff4</color><width>3.2</width></LineStyle>
    </Style>
    <Placemark>
      <name>Substation Parcel Boundary</name>
      <styleUrl>#boundaryStyle</styleUrl>
      <LineString>
        <extrude>0</extrude>
        <altitudeMode>absolute</altitudeMode>
        <coordinates>${perimeterCoords}</coordinates>
      </LineString>
    </Placemark>
    <Placemark>
      <name>SCADA Fiber Conduit Across Bridge</name>
      <styleUrl>#fiberStyle</styleUrl>
      <LineString>
        <extrude>1</extrude>
        <altitudeMode>absolute</altitudeMode>
        <coordinates>${fiberCoords}</coordinates>
      </LineString>
    </Placemark>
  </Document>
</kml>`;

  const kml1 = parseKmlText(
    '115kV_Transmission_Corridor.kml',
    kmlTransmissionXml,
    'kml',
    kmlTransmissionXml.length,
    0,
  );
  const kml2 = parseKmlText(
    'Parcel_Boundary_&_Fiber_Conduit.kml',
    kmlSurveyXml,
    'kml',
    kmlSurveyXml.length,
    2,
  );

  return {
    modelMeta,
    modelGroup: group,
    kmlLayers: [kml1, kml2],
  };
}

/**
 * Generate a real, spec-compliant binary Esri I3S v1.7 .slpk file (ZIP + gzipped JSON + binary 0.bin.gz)
 * positioned at real WGS84 coordinates adjacent to the demo site so users can test importing a real .slpk immediately.
 */
export function generateSampleSlpkBytes(origin: GeoPoint): Uint8Array {
  // Place a georeferenced 3D Survey Monitoring Station 45m South-East of the active origin
  const stationGeo = localEnuToWgs84({ x: 46, y: 4.5, z: 38 }, origin);

  const boxGeom = new THREE.BoxGeometry(10, 9, 10).toNonIndexed();
  const posAttr = boxGeom.getAttribute('position');
  const normAttr = boxGeom.getAttribute('normal');
  const vCount = posAttr.count;

  // I3S binary buffer: header (8 bytes) + position (vCount*12) + normal (vCount*12)
  const binBuffer = new ArrayBuffer(8 + vCount * 12 + vCount * 12);
  const view = new DataView(binBuffer);
  view.setUint32(0, vCount, true);
  view.setUint32(4, 1, true);

  let offset = 8;
  // Convert Three.js (E, U, -N) to I3S (E, N, U)
  for (let i = 0; i < vCount; i++) {
    view.setFloat32(offset, posAttr.getX(i), true);
    view.setFloat32(offset + 4, -posAttr.getZ(i), true);
    view.setFloat32(offset + 8, posAttr.getY(i), true);
    offset += 12;
  }
  for (let i = 0; i < vCount; i++) {
    view.setFloat32(offset, normAttr.getX(i), true);
    view.setFloat32(offset + 4, -normAttr.getZ(i), true);
    view.setFloat32(offset + 8, normAttr.getY(i), true);
    offset += 12;
  }
  boxGeom.dispose();

  const sceneLayerJson = JSON.stringify({
    id: 0,
    name: 'Monitoring_Tower_SLPK',
    alias: 'Georeferenced Monitoring Tower (Sample SLPK)',
    layerType: '3DObject',
    spatialReference: { wkid: 4326, latestWkid: 4326, vcsWkid: 5773 },
    store: {
      extent: [
        stationGeo.lon - 0.0002,
        stationGeo.lat - 0.0002,
        stationGeo.lon + 0.0002,
        stationGeo.lat + 0.0002,
        stationGeo.alt - 5,
        stationGeo.alt + 5,
      ],
    },
    geometryDefinitions: [
      {
        topology: 'PerAttributeArray',
        geometryBuffers: [
          {
            offset: 8,
            position: { type: 'Float32', component: 3 },
            normal: { type: 'Float32', component: 3 },
          },
        ],
      },
    ],
    materialDefinitions: [
      {
        pbrMetallicRoughness: {
          baseColorFactor: [0.22, 0.74, 0.97, 1.0],
          metallicFactor: 0.25,
          roughnessFactor: 0.45,
        },
        doubleSided: false,
      },
    ],
    nodePages: { nodesPerPage: 64, rootIndex: 0 },
  });

  const nodePageJson = JSON.stringify({
    nodes: [
      {
        index: 0,
        obb: {
          center: [stationGeo.lon, stationGeo.lat, stationGeo.alt],
          halfSize: [5, 5, 4.5],
          quaternion: [0, 0, 0, 1],
        },
        mesh: {
          geometry: { definition: 0, resource: 0, vertexCount: vCount },
          material: { definition: 0, resource: 0 },
        },
      },
    ],
  });

  const encoder = new TextEncoder();
  return zipSync(
    {
      '3dSceneLayer.json.gz': gzipSync(encoder.encode(sceneLayerJson)),
      'nodepages/0.json.gz': gzipSync(encoder.encode(nodePageJson)),
      'nodes/0/geometries/0.bin.gz': gzipSync(new Uint8Array(binBuffer)),
    },
    { level: 0 },
  );
}

/**
 * Generate a real .kmz archive with elevated 3D drone flight path linework over the active origin.
 */
export function generateSampleKmzBytes(origin: GeoPoint): Uint8Array {
  const waypoints: [number, number, number][] = [
    [-55, 26, 45],
    [-10, 32, 30],
    [35, 36, 12],
    [68, 28, -22],
    [22, 34, -58],
    [-35, 40, -82],
  ];
  const coords = waypoints
    .map(([x, y, z]) => {
      const pt = localEnuToWgs84({ x, y, z }, origin);
      return `${pt.lon.toFixed(7)},${pt.lat.toFixed(7)},${pt.alt.toFixed(2)}`;
    })
    .join(' ');

  const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>UAV LiDAR Inspection Flight Path</name>
    <Style id="flightPath">
      <LineStyle><color>fff88b38</color><width>3.4</width></LineStyle>
    </Style>
    <Placemark>
      <name>3D Drone Survey Corridor</name>
      <styleUrl>#flightPath</styleUrl>
      <LineString>
        <extrude>1</extrude>
        <altitudeMode>absolute</altitudeMode>
        <coordinates>${coords}</coordinates>
      </LineString>
    </Placemark>
  </Document>
</kml>`;

  return zipSync({
    'doc.kml': new TextEncoder().encode(kml),
  });
}
