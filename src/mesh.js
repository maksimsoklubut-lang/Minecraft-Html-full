import { blocks, isPlant } from './blocks.js'
import { LIGHT_LIMIT, LIGHT_RADIUS } from './lamps.js'

// A merged quad can span up to 256 blocks. Store atlas cell and repeating
// local UV in the same attribute. Split them before interpolation so a texel
// stays crisp even on GPUs with limited fragment precision.
export function installTiling(material, lampUniforms, waterFrame = null) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, lampUniforms)
    shader.vertexShader =
      'varying vec2 tile; varying vec3 lampPosition;\n' +
      shader.vertexShader.replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
       lampPosition = (modelMatrix * vec4(position, 1.0)).xyz;
       tile = floor(vMapUv / 512.0);
       vMapUv -= tile * 512.0;`
      )
    shader.fragmentShader =
      `varying vec2 tile;
       varying vec3 lampPosition;
       uniform vec3 lampCenters[${LIGHT_LIMIT}];
       uniform int lampCount;
      ` +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `vec2 atlasUV = (tile + clamp(fract(vMapUv), 0.001, 0.999)) / 16.0;
       // Derivatives must be taken before fract() or each repeated tile
       // border gets a blurry line. Level 4 is exactly one texel per tile.
       vec2 dx = dFdx(vMapUv) * 16.0;
       vec2 dy = dFdy(vMapUv) * 16.0;
       float lod = 0.5 * log2(max(1.0, max(dot(dx, dx), dot(dy, dy))));
       vec4 atlasSample = textureLod(map, atlasUV, clamp(lod - 0.25, 0.0, 4.0));
       diffuseColor *= atlasSample;`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
       if (lampCount > 0) {
         // Evaluate per pixel so merged ground quads can hold pools of light.
         float range2 = ${LIGHT_RADIUS ** 2}.0;
         float d2 = range2;
         for (int i = 0; i < ${LIGHT_LIMIT}; i++) {
           if (i >= lampCount) break;
           vec3 offset = lampPosition - lampCenters[i];
           d2 = min(d2, dot(offset, offset));
         }
         float strength = 1.0 - d2 / range2;
         vec3 glow = vec3(1.48, 0.88, 0.38) * strength * strength;
         diffuseColor.rgb = max(diffuseColor.rgb, atlasSample.rgb * glow * (0.54 + 0.46 * vColor.rgb));
       }`
        )
    if (waterFrame) {
      shader.uniforms.waterFrame = waterFrame
      shader.vertexShader =
        'uniform float waterFrame;\n' +
        shader.vertexShader.replace(
          'vMapUv -= tile * 512.0;',
          'vMapUv -= tile * 512.0; tile=vec2(mod(waterFrame,16.0),1.0-floor(waterFrame/16.0));'
        )
    }
  }
  material.customProgramCacheKey = () => (waterFrame ? 'atlas-water' : 'atlas-solid')
  return material
}

const WATER = 6,
  GLASS = 10
const opaque = new Uint8Array(256).fill(1)
const plant = new Uint8Array(256)
for (let id = 0; id < blocks.length; id++) {
  if (isPlant(id)) {
    plant[id] = 1
    opaque[id] = 0
  }
}
for (const id of [0, WATER, GLASS]) opaque[id] = 0

// One voxel of padding on every side allows branch-free neighbor sampling.
// The face's right and up directions define UV orientation and winding.
const Z = 18,
  Y = Z * Z,
  LEN = 65536
const faces = [
  { normal: Y, right: 1, up: -Z, tile: 'top', rgb: [1.02, 1.0, 0.96] },
  { normal: -Y, right: 1, up: Z, tile: 'bottom', rgb: [0.44, 0.47, 0.55] },
  { normal: 1, right: -Z, up: Y, tile: 'side', rgb: [0.57, 0.61, 0.69] },
  { normal: -1, right: Z, up: Y, tile: 'side', rgb: [0.92, 0.89, 0.83] },
  { normal: Z, right: 1, up: Y, tile: 'side', rgb: [0.78, 0.78, 0.77] },
  { normal: -Z, right: -1, up: Y, tile: 'side', rgb: [0.61, 0.64, 0.71] }
]
const leafLight = [0.96, 1.0, 0.95]

function prepare(voxels, light, data, west, east, north, south) {
  // At the fog boundary, replicate the nearest cell instead of building
  // hundreds of underground wall faces against an absent neighbor.
  light.fill(15, 257 * Y)
  for (let y = 255; y >= 0; --y) {
    const base = y * 256,
      start = (y + 1) * Y
    for (let z = 0; z < 16; z++) {
      const row = start + (z + 1) * Z,
        src = base + z * 16
      voxels[row] = west ? west[src + 15] : data[src]
      for (let x = 0; x < 16; ++x) voxels[row + 1 + x] = data[src + x]
      voxels[row + 17] = east ? east[src] : data[src + 15]
    }
    for (let i = 0; i < Z; ++i) {
      const src = base + Math.min(15, Math.max(i - 1, 0))
      voxels[start + i] = north ? north[src + 240] : data[src]
      voxels[start + 17 * Z + i] = south ? south[src] : data[src + 240]
    }
    // A vertical walk captures tree canopies, roofs and water depth.
    for (let p = start; p < start + Y; ++p) {
      const id = voxels[p]
      light[p] = Math.max(0, light[p + Y] - (opaque[id] ? 7 : id === WATER ? 1 : 0))
    }
  }
}

function brightness(sky) {
  return 45 + sky * 14
}

// Average skylight only from visible samples. Darken concave corners and
// suppress light leaking diagonally between two touching solid neighbors.
function shade(voxels, light, p, right, up) {
  const a = p + right,
    b = p + up,
    c = a + up
  const u = opaque[voxels[a]],
    v = opaque[voxels[b]]
  if (u && v) return Math.round(brightness(light[p]) * 0.48)
  const w = opaque[voxels[c]],
    n = u + v + w
  const sky = light[p] + (1 - u) * light[a] + (1 - v) * light[b] + (1 - w) * light[c]
  return Math.round(brightness(sky / (4 - n)) * (1 - 0.16 * n))
}

// A stream reuses typed storage while building geometry and only copies
// the occupied region once, into a compact transferable array.
class Stream {
  constructor(Type) {
    this.buffer = new Type(8192)
    this.length = 0
  }
  push(...values) {
    if (this.length + values.length > this.buffer.length) {
      const larger = new this.buffer.constructor(this.buffer.length * 2)
      larger.set(this.buffer)
      this.buffer = larger
    }
    for (let i = 0; i < values.length; ++i) this.buffer[this.length + i] = values[i]
    this.length += values.length
  }
  finish() {
    const data = this.buffer.slice(0, this.length)
    this.length = 0
    return data
  }
}

class Geometry {
  constructor() {
    this.position = new Stream(Float32Array)
    this.color = new Stream(Float32Array)
    this.uv = new Stream(Float32Array)
    this.index = new Stream(Uint32Array)
  }

  quad(tile, width, height, rgb, a, b, c, d, twoSided = false) {
    const i = this.uv.length / 2,
      u = (tile % 16) * 512,
      v = (15 - (tile >> 4)) * 512
    this.uv.push(u, v, u + width, v, u + width, v + height, u, v + height)
    const r = rgb[0] / 255,
      g = rgb[1] / 255,
      s = rgb[2] / 255
    this.color.push(a * r, a * g, a * s, b * r, b * g, b * s, c * r, c * g, c * s, d * r, d * g, d * s)
    // Pick the smoother of the two diagonals for ambient occlusion.
    if (a + c > b + d) this.index.push(i, i + 1, i + 3, i + 1, i + 2, i + 3)
    else this.index.push(i, i + 1, i + 2, i, i + 2, i + 3)
    if (twoSided) this.index.push(i, i + 2, i + 1, i, i + 3, i + 2)
  }

  foliage(x, y, z, tile, level) {
    for (const offset of [0, 1]) {
      const a = z + offset,
        b = z + 1 - offset
      this.position.push(x, y, a, x + 1, y, b, x + 1, y + 1, b, x, y + 1, a)
      this.quad(tile, 1, 1, leafLight, level, level, level, level, true)
    }
  }

  face(f, x, y, z, width, height, tile, low, a, b, c, d) {
    const X = x + width,
      H = y + height - low,
      B = z + height,
      R = z + width,
      T = y + 1 - low
    switch (f) {
      case 0:
        this.position.push(x, T, B, X, T, B, X, T, z, x, T, z)
        break
      case 1:
        this.position.push(x, y, z, X, y, z, X, y, B, x, y, B)
        break
      case 2:
        this.position.push(x + 1, y, R, x + 1, y, z, x + 1, H, z, x + 1, H, R)
        break
      case 3:
        this.position.push(x, y, z, x, y, R, x, H, R, x, H, z)
        break
      case 4:
        this.position.push(x, y, z + 1, X, y, z + 1, X, H, z + 1, x, H, z + 1)
        break
      case 5:
        this.position.push(X, y, z, x, y, z, x, H, z, X, H, z)
        break
    }
    this.quad(tile, width, height, faces[f].rgb, a, b, c, d)
  }

  finish() {
    return {
      position: this.position.finish(),
      uv: this.uv.finish(),
      color: this.color.finish(),
      index: this.index.finish()
    }
  }
}

// Only faces with constant lighting may merge. The list avoids scanning
// six mostly empty masks on every edit, including high above the terrain.
function merge(mask, list, count, solid, water) {
  for (let i = 0; i < count; ++i) {
    const start = list[i],
      value = mask[start]
    if (!value) continue
    const f = start >>> 16,
      x = start & 15,
      z = (start >> 4) & 15,
      y = (start >> 8) & 255
    const eastWest = f === 2 || f === 3
    const dx = eastWest ? 16 : 1,
      dy = f < 2 ? 16 : 256
    const maxW = 16 - (eastWest ? z : x)
    const low = value & 0x20000 ? 0.125 : 0
    const maxH = f < 2 ? 16 - z : low ? 1 : 256 - y
    let w = 1,
      h = 1
    while (w < maxW && mask[start + w * dx] === value) ++w
    rows: while (h < maxH) {
      for (let j = 0; j < w; ++j) if (mask[start + h * dy + j * dx] !== value) break rows
      ++h
    }
    for (let v = 0; v < h; ++v) for (let u = 0; u < w; ++u) mask[start + v * dy + u * dx] = 0
    const l = (value >> 8) & 255,
      geometry = value & 0x10000 ? water : solid
    geometry.face(f, x, y, z, w, h, value & 255, low, l, l, l, l)
  }
}

// Scratch arrays stay local to each worker. Only the finished geometry
// leaves the worker, so these buffers can be reused across requests.
let scratch
export function mesh(data, west, east, north, south) {
  const { voxels, light, mask, list, solid, water } = (scratch ??= {
    solid: new Geometry(),
    water: new Geometry(),
    voxels: new Uint8Array(258 * Y),
    light: new Uint8Array(258 * Y),
    mask: new Uint32Array(6 * LEN),
    list: new Uint32Array(6 * LEN)
  })
  prepare(voxels, light, data, west, east, north, south)
  let count = 0
  for (let i = 0; i < LEN; ++i) {
    const id = data[i]
    if (!id) continue
    const x = i & 15,
      z = (i >> 4) & 15,
      y = i >> 8
    const p = (y + 1) * Y + (z + 1) * Z + x + 1
    if (plant[id]) {
      solid.foliage(x, y, z, blocks[id].side, brightness(light[p]))
      continue
    }
    // Most cells are buried. Reject them before entering the face loop.
    if (
      opaque[voxels[p + Y]] &&
      opaque[voxels[p - Y]] &&
      opaque[voxels[p + 1]] &&
      opaque[voxels[p - 1]] &&
      opaque[voxels[p + Z]] &&
      opaque[voxels[p - Z]]
    )
      continue
    const liquid = id === WATER
    const low = liquid && !voxels[p + Y] ? 0.125 : 0
    for (let f = 0; f < 6; ++f) {
      if (f === 1 && y === 0) continue
      const face = faces[f],
        n = p + face.normal,
        neighbor = voxels[n]
      if (opaque[neighbor] || neighbor === id || (liquid && neighbor === GLASS)) continue
      const tile = blocks[id][face.tile]
      const u = face.right,
        v = face.up,
        lit = id === 32 || id === 43 || id === 85
      const a = lit ? 255 : shade(voxels, light, n, -u, -v)
      const b = lit ? 255 : shade(voxels, light, n, u, -v)
      const c = lit ? 255 : shade(voxels, light, n, u, v)
      const d = lit ? 255 : shade(voxels, light, n, -u, v)
      if (a === b && b === c && c === d) {
        const key = f * LEN + i
        mask[key] = tile | (a << 8) | (liquid ? 0x10000 : 0) | (low ? 0x20000 : 0)
        list[count++] = key
      } else {
        ;(liquid ? water : solid).face(f, x, y, z, 1, 1, tile, low, a, b, c, d)
      }
    }
  }
  merge(mask, list, count, solid, water)
  return { solid: solid.finish(), water: water.finish() }
}

// Group deep geometry into the tail of the same index buffer. Preserve
// complete quads and their winding. The visible range can then expand when
// the player digs into caves without a separate mesh or a second draw.
export function partitionDeep({ index, position }) {
  let limit = index.length
  for (let i = 0; i < limit;) {
    let deep = true
    for (let j = i; j < i + 6; j++)
      if (position[3 * index[j] + 1] > 36) {
        deep = false
        break
      }
    if (!deep) {
      i += 6
      continue
    }
    limit -= 6
    for (let j = 0; j < 6; j++) {
      const saved = index[i + j]
      index[i + j] = index[limit + j]
      index[limit + j] = saved
    }
  }
  return limit
}
