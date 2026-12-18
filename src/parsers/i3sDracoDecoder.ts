/**
 * Offline Esri I3S Draco Mesh Decoder (Draco 1.5 WASM / JS)
 *
 * Uses the exact verified Draco 1.5 API from Three.js `draco_wasm_wrapper.js`:
 *  - `onModuleLoaded` wrapped in `{ draco }` to prevent Emscripten thenable hangs
 *  - `DecodeArrayToMesh` + `GetTrianglesUInt32Array` + `GetAttributeDataArrayForAllPoints`
 *  - Esri I3S attribute metadata extraction (`i3s-scale_x`, `i3s-scale_y`, `uv-region`)
 */

export interface DecodedI3sDracoMesh {
  positions: Float32Array;
  normals: Float32Array | null;
  uvs: Float32Array | null;
  colors: Float32Array | null;
  indices: Uint32Array | Uint16Array | null;
  vertexCount: number;
  hasI3sScale: boolean;
  scaleX: number;
  scaleY: number;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type DracoModule = any;

let dracoModulePromise: Promise<DracoModule | null> | null = null;

/**
 * Check for Draco bitstream magic header: ASCII "DRACO" (0x44 0x52 0x41 0x43 0x4F).
 */
export function isDracoCompressed(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 10 &&
    bytes[0] === 0x44 &&
    bytes[1] === 0x52 &&
    bytes[2] === 0x41 &&
    bytes[3] === 0x43 &&
    bytes[4] === 0x4f
  );
}

function loadScriptOnce(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[data-draco-src="${src}"]`);
    if (existing) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.dataset.dracoSrc = src;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(script);
  });
}

async function getDracoModule(): Promise<DracoModule | null> {
  if (dracoModulePromise) return dracoModulePromise;

  dracoModulePromise = (async () => {
    try {
      const win = window as unknown as {
        DracoDecoderModule?: (cfg: Record<string, unknown>) => unknown;
      };

      const useWasm = typeof WebAssembly === 'object';
      if (typeof win.DracoDecoderModule !== 'function') {
        try {
          await loadScriptOnce(useWasm ? './draco/draco_wasm_wrapper.js' : './draco/draco_decoder.js');
        } catch {
          await loadScriptOnce('./draco/draco_decoder.js');
        }
      }

      if (typeof win.DracoDecoderModule !== 'function') {
        return null;
      }

      let wasmBinary: ArrayBuffer | undefined;
      if (useWasm) {
        try {
          const res = await fetch('./draco/draco_decoder.wasm');
          if (res.ok) {
            wasmBinary = await res.arrayBuffer();
          }
        } catch {
          // Pure JS fallback handles missing WASM
        }
      }

      // Wrap Emscripten module inside `{ draco }` via `onModuleLoaded` to avoid thenable loop
      const wrapped = await new Promise<{ draco: DracoModule }>((resolve, reject) => {
        const timer = window.setTimeout(() => reject(new Error('Draco module load timeout')), 10000);
        const config: Record<string, unknown> = {
          locateFile: (file: string) => `./draco/${file}`,
          onModuleLoaded: (draco: DracoModule) => {
            window.clearTimeout(timer);
            resolve({ draco });
          },
        };
        if (wasmBinary) {
          config.wasmBinary = wasmBinary;
        }
        try {
          win.DracoDecoderModule!(config);
        } catch (err) {
          window.clearTimeout(timer);
          reject(err);
        }
      });

      return wrapped.draco;
    } catch {
      return null;
    }
  })();

  return dracoModulePromise;
}

function readFloat32Attribute(
  draco: DracoModule,
  decoder: any,
  mesh: any,
  attr: any,
): Float32Array {
  const numPoints = mesh.num_points();
  const numComp = attr.num_components();
  const count = numPoints * numComp;
  const byteLength = count * 4;
  const ptr = draco._malloc(byteLength);
  try {
    decoder.GetAttributeDataArrayForAllPoints(mesh, attr, draco.DT_FLOAT32, byteLength, ptr);
    return new Float32Array(draco.HEAPF32.buffer, ptr, count).slice();
  } finally {
    draco._free(ptr);
  }
}

function readUInt8Attribute(
  draco: DracoModule,
  decoder: any,
  mesh: any,
  attr: any,
): Uint8Array {
  const numPoints = mesh.num_points();
  const numComp = attr.num_components();
  const count = numPoints * numComp;
  const ptr = draco._malloc(count);
  try {
    decoder.GetAttributeDataArrayForAllPoints(mesh, attr, draco.DT_UINT8, count, ptr);
    return new Uint8Array(draco.HEAPU8.buffer, ptr, count).slice();
  } finally {
    draco._free(ptr);
  }
}

function readUInt16Attribute(
  draco: DracoModule,
  decoder: any,
  mesh: any,
  attr: any,
): Uint16Array {
  const numPoints = mesh.num_points();
  const numComp = attr.num_components();
  const count = numPoints * numComp;
  const byteLength = count * 2;
  const ptr = draco._malloc(byteLength);
  try {
    decoder.GetAttributeDataArrayForAllPoints(mesh, attr, draco.DT_UINT16, byteLength, ptr);
    return new Uint16Array(draco.HEAPU16.buffer, ptr, count).slice();
  } finally {
    draco._free(ptr);
  }
}

/**
 * Decode an Esri I3S Draco-compressed binary geometry buffer into typed arrays,
 * preserving Esri's `i3s-scale_x`, `i3s-scale_y`, and `uv-region` atlas transforms.
 */
export async function decodeI3sDracoMesh(bytes: Uint8Array): Promise<DecodedI3sDracoMesh | null> {
  if (!isDracoCompressed(bytes)) return null;
  const draco = await getDracoModule();
  if (!draco) return null;

  const decoder = new draco.Decoder();
  const mesh = new draco.Mesh();
  const metadataQuerier = new draco.MetadataQuerier();

  try {
    const int8 = new Int8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const geomType = decoder.GetEncodedGeometryType(int8);
    if (geomType !== draco.TRIANGULAR_MESH) {
      return null;
    }

    const status = decoder.DecodeArrayToMesh(int8, int8.byteLength, mesh);
    if (!status.ok() || mesh.ptr === 0) {
      return null;
    }

    const numPoints = mesh.num_points();
    const numFaces = mesh.num_faces();
    if (numPoints < 3 || numFaces < 1) {
      return null;
    }

    // 1. Decode triangle indices directly from WASM heap
    const numIndices = numFaces * 3;
    const idxByteLen = numIndices * 4;
    const idxPtr = draco._malloc(idxByteLen);
    let indices: Uint32Array | Uint16Array;
    try {
      decoder.GetTrianglesUInt32Array(mesh, idxByteLen, idxPtr);
      const rawU32 = new Uint32Array(draco.HEAPU32.buffer, idxPtr, numIndices);
      indices = numPoints > 65535 ? rawU32.slice() : Uint16Array.from(rawU32);
    } finally {
      draco._free(idxPtr);
    }

    // 2. Decode POSITION + Esri i3s-scale_x / i3s-scale_y metadata
    const posAttrId = decoder.GetAttributeId(mesh, draco.POSITION);
    if (posAttrId < 0) return null;

    const posAttr = decoder.GetAttribute(mesh, posAttrId);
    const posComp = posAttr.num_components();
    const rawPos = readFloat32Attribute(draco, decoder, mesh, posAttr);

    let hasI3sScale = false;
    let scaleX = 1.0;
    let scaleY = 1.0;

    const readScaleMeta = (meta: any) => {
      if (!meta || meta.ptr === 0) return;
      if (metadataQuerier.HasEntry(meta, 'i3s-scale_x')) {
        const sx = metadataQuerier.GetDoubleEntry(meta, 'i3s-scale_x');
        if (Number.isFinite(sx) && sx !== 0) {
          scaleX = sx;
          hasI3sScale = true;
        }
      }
      if (metadataQuerier.HasEntry(meta, 'i3s-scale_y')) {
        const sy = metadataQuerier.GetDoubleEntry(meta, 'i3s-scale_y');
        if (Number.isFinite(sy) && sy !== 0) {
          scaleY = sy;
          hasI3sScale = true;
        }
      }
    };

    readScaleMeta(decoder.GetAttributeMetadata(mesh, posAttrId));
    if (!hasI3sScale && typeof decoder.GetMetadata === 'function') {
      readScaleMeta(decoder.GetMetadata(mesh));
    }

    const positions = new Float32Array(numPoints * 3);
    for (let i = 0; i < numPoints; i++) {
      positions[i * 3] = rawPos[i * posComp] * scaleX;
      positions[i * 3 + 1] = rawPos[i * posComp + 1] * scaleY;
      positions[i * 3 + 2] = posComp >= 3 ? rawPos[i * posComp + 2] : 0;
    }

    // 3. Decode NORMAL (optional)
    let normals: Float32Array | null = null;
    const normAttrId = decoder.GetAttributeId(mesh, draco.NORMAL);
    if (normAttrId >= 0) {
      const normAttr = decoder.GetAttribute(mesh, normAttrId);
      const nc = normAttr.num_components();
      const rawNorm = readFloat32Attribute(draco, decoder, mesh, normAttr);
      normals = new Float32Array(numPoints * 3);
      for (let i = 0; i < numPoints; i++) {
        normals[i * 3] = rawNorm[i * nc];
        normals[i * 3 + 1] = rawNorm[i * nc + 1];
        normals[i * 3 + 2] = nc >= 3 ? rawNorm[i * nc + 2] : 1;
      }
    }

    // 4. Decode UV0 + optional Esri uv-region atlas remapping
    let uvs: Float32Array | null = null;
    const uvAttrId = decoder.GetAttributeId(mesh, draco.TEX_COORD);
    if (uvAttrId >= 0) {
      const uvAttr = decoder.GetAttribute(mesh, uvAttrId);
      const uc = uvAttr.num_components();
      const rawUv = readFloat32Attribute(draco, decoder, mesh, uvAttr);
      uvs = new Float32Array(numPoints * 2);
      for (let i = 0; i < numPoints; i++) {
        uvs[i * 2] = rawUv[i * uc];
        uvs[i * 2 + 1] = rawUv[i * uc + 1];
      }

      const uvRegionId = decoder.GetAttributeIdByMetadataEntry(
        mesh,
        'i3s-attribute-type',
        'uv-region',
      );
      if (uvRegionId >= 0) {
        const regAttr = decoder.GetAttribute(mesh, uvRegionId);
        if (regAttr.num_components() >= 4) {
          const rawReg = readUInt16Attribute(draco, decoder, mesh, regAttr);
          const rc = regAttr.num_components();
          for (let i = 0; i < numPoints; i++) {
            const uMin = rawReg[i * rc] / 65535;
            const vMin = rawReg[i * rc + 1] / 65535;
            const uMax = rawReg[i * rc + 2] / 65535;
            const vMax = rawReg[i * rc + 3] / 65535;
            if (uMax > uMin && vMax > vMin) {
              const uFrac = ((uvs[i * 2] % 1) + 1) % 1;
              const vFrac = ((uvs[i * 2 + 1] % 1) + 1) % 1;
              uvs[i * 2] = uMin + uFrac * (uMax - uMin);
              uvs[i * 2 + 1] = vMin + vFrac * (vMax - vMin);
            }
          }
        }
      }
    }

    // 5. Decode COLOR (optional)
    let colors: Float32Array | null = null;
    const colorAttrId = decoder.GetAttributeId(mesh, draco.COLOR);
    if (colorAttrId >= 0) {
      const colorAttr = decoder.GetAttribute(mesh, colorAttrId);
      const cc = colorAttr.num_components();
      const rawCol = readUInt8Attribute(draco, decoder, mesh, colorAttr);
      colors = new Float32Array(numPoints * 3);
      for (let i = 0; i < numPoints; i++) {
        colors[i * 3] = rawCol[i * cc] / 255;
        colors[i * 3 + 1] = rawCol[i * cc + 1] / 255;
        colors[i * 3 + 2] = rawCol[i * cc + 2] / 255;
      }
    }

    return {
      positions,
      normals,
      uvs,
      colors,
      indices,
      vertexCount: numPoints,
      hasI3sScale,
      scaleX,
      scaleY,
    };
  } finally {
    draco.destroy(metadataQuerier);
    draco.destroy(mesh);
    draco.destroy(decoder);
  }
}
