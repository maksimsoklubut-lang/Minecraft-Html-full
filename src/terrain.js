// The same world coordinates feed every pass, including the tree margin.
// This keeps generation independent of chunk loading order and worker count.
export const SEA = 60
const { floor, min, max, abs, imul } = Math
const mix = (a, b, t) => a + (b - a) * t
const ease = (t) => t * t * (3 - 2 * t)
const fade = (a, b, x) => ease(min(1, max(0, (x - a) / (b - a))))

function hash(seed, x, z) {
  let n = imul(x, 0x9e3779b1) ^ imul(z, 0x85ebca77) ^ seed
  n = imul(n ^ (n >>> 16), 0x7feb352d)
  n = imul(n ^ (n >>> 15), 0x846ca68b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

function noise(seed, x, z, size) {
  x /= size
  z /= size
  const i = floor(x),
    k = floor(z)
  const u = ease(x - i),
    v = ease(z - k)
  return (
    mix(
      mix(hash(seed, i, k), hash(seed, i + 1, k), u),
      mix(hash(seed, i, k + 1), hash(seed, i + 1, k + 1), u),
      v
    ) *
      2 -
    1
  )
}

// The title world's starting valley. Noise erodes the edges of a series of
// overlapping basins and a folded ridge, then blends back into normal terrain.
function valley(x, z, detail) {
  const u = x + noise(1729, x, z, 16) * 3
  const v = z + noise(3861, x, z, 12) * 2
  const shore = min(
    Math.hypot(u + 2, v + 23) - 13,
    Math.hypot(u - 9, v + 32) - 13,
    Math.hypot(u + 5, v + 41) - 9,
    Math.hypot(u + 14, v + 47) - 8,
    Math.hypot(u - 4, v + 54) - 8
  )
  const bank = 60 + (shore < 0 ? max(-7, shore * 0.78) : min(10, shore * 0.59))
  const ridge = abs(v + 66 + noise(53, x, z, 23) * 6)
  const peak = max(0, 17 + 21 * abs(noise(791, x, z, 22)) + 7 * noise(89, x, z, 9) - 1.45 * ridge)
  return bank + peak + detail * 0.62 + 2.8 * noise(171, x, z, 21)
}

export function surface(seed, x, z, flat = false) {
  if (flat) return SEA + 4
  const detail = 2.9 * noise(seed + 56, x, z, 14) + 1.25 * noise(seed + 7, x, z, 6)
  const d2 = x * x + z * z
  const intro = seed === 12345 && d2 < 12544
  const h = intro ? valley(x, z, detail) : 0
  if (intro && d2 < 8100) return floor(h)
  const range = noise(seed + 901, x, z, 116) + noise(seed + 902, x, z, 37) * 0.25
  const mountains =
    fade(0.23, 0.94, range) *
    (29 + 30 * abs(noise(seed + 650, x, z, 33)) + 6 * noise(seed + 29, x, z, 13))
  let y =
    SEA + 4 + noise(seed + 100, x, z, 83) * 15 + noise(seed + 33, x, z, 31) * 7 + detail + mountains
  // A small dry clearing at spawn even on seeds starting in an ocean.
  if (d2 < 1024) y = mix(66 + detail * 0.75, y, fade(16, 1024, d2))
  if (intro) y = mix(h, y, fade(8100, 12544, d2))
  return floor(y)
}

function climate(seed, x, z, y) {
  if (y >= 86 + noise(seed + 84, x, z, 10) * 3) return 29 // snow line
  if (y > 79 + noise(seed + 11, x, z, 9) * 4) return 3
  if (y < SEA - 1) {
    const s = noise(seed + 12, x, z, 9)
    return s > 0.62 ? 27 : s < -0.35 ? 13 : 7
  }
  if (y <= SEA + 1 + noise(seed + 66, x, z, 8)) return 7
  if (noise(seed + 23, x, z, 114) * fade(8100, 22500, x * x + z * z) > 0.52) return 7
  return 1
}

// Cluster mineral deposits in 2x2x2 cells. One hash per pair of layers
// controls the deposit, with irregular gaps around its edges.
function stoneColumn(data, seed, x, z, i, top) {
  const vein = hash(seed + 191, x >> 1, z >> 1) * 4294967296
  for (let y = 1; y <= top; y += 2) {
    let n = imul(vein ^ imul(y, 0x27d4eb2d), 0x85ebca6b)
    n = (n ^ (n >>> 16)) & 65535
    const block =
      y < 16 && n < 270 ? 17 : y < 32 && n < 565 ? 16 : y < 56 && n < 1400 ? 15 : n < 2990 ? 14 : 3
    data[i + y * 256] = block !== 3 && hash(seed + y, x, z) < 0.28 ? 3 : block
    if (y < top) data[i + (y + 1) * 256] = block !== 3 && hash(seed + y + 1, x, z) < 0.28 ? 3 : block
  }
}

// Intersections of zero contours and undulating depth fields form tunnels.
// Keep a roof under lakes and beaches to prevent open water bottoms.
function caves(data, seed, x, z, i, top) {
  for (let layer = 0; layer < 3; layer++) {
    const s = seed + 108 * layer
    const distance = abs(noise(s + 57, x, z, 22))
    if (distance > 0.25) continue
    const radius = 4.3 + noise(s + 58, x, z, 17) * 1.8
    const span = radius * radius - (distance * 23) ** 2
    if (span <= 0) continue
    const middle = 13 + layer * 16 + 10 * noise(s + 93, x, z, 30)
    const half = Math.sqrt(span)
    const high = min(floor(middle + half), top - 4)
    for (let y = max(2, floor(middle - half)); y <= high; y++) data[i + y * 256] = 0
  }
}

function tree(data, x, z, y, log, variation) {
  const spruce = log === 21
  const height = (spruce ? 7 : log === 19 ? 5 : 4) + floor(variation * 3)
  function put(dx, dy, dz, id) {
    const u = x + dx,
      v = z + dz
    if (u < 0 || v < 0 || u >= 16 || v >= 16) return
    const i = u + 16 * v + (y + dy) * 256,
      old = data[i]
    if (!old || old === 5 || old === 20 || old === 22 || old === 30 || (old >= 23 && old <= 25)) {
      if (id === log || (old !== 5 && old !== 20 && old !== 22)) data[i] = id
    }
  }
  function foliage(dx, dy, dz, size, round) {
    for (let a = -size; a <= size; a++)
      for (let b = -size; b <= size; b++) {
        if (round && size && abs(a) === size && abs(b) === size) continue
        put(dx + a, dy, dz + b, log + 1)
      }
  }
  for (let dy = 1; dy <= height; dy++) put(0, dy, 0, log)
  if (spruce) {
    for (let k = 0; k <= height - 3; k++) {
      foliage(0, height - k, 0, k < 2 ? 1 : k % 2 ? 1 : 2, k % 3 !== 1)
    }
    foliage(0, height + 1, 0, 0, false)
    return
  }
  foliage(0, height - 2, 0, 2, true)
  foliage(0, height - 1, 0, 2, variation < 0.42)
  foliage(0, height, 0, 1, false)
  foliage(0, height + 1, 0, 1, true)
  if (log === 4 && variation > 0.46) {
    const dx = variation > 0.73 ? 1 : -1
    const dz = (floor(variation * 100) % 3) - 1
    put(dx, height - 2, 0, log)
    put(dx, height - 1, dz, log)
    foliage(2 * dx, height - 1, dz, 1, false)
    foliage(2 * dx, height, dz, 1, true)
  }
}

function woodland(data, seed, x0, z0) {
  // A jittered 4-block grid limits overlap. Include the cells directly
  // outside this chunk so crowns continue across every border.
  for (let gx = x0 - 4; gx < x0 + 20; gx += 4)
    for (let gz = z0 - 4; gz < z0 + 20; gz += 4) {
      const x = gx + floor(hash(seed + 71, gx, gz) * 3)
      const z = gz + floor(hash(seed + 72, gx, gz) * 3)
      if (abs(x) < 6 && abs(z) < 6) continue
      if (seed === 12345 && z >= -30 && z <= 8 && abs(x) < 19) continue
      const grove = seed === 12345 && (x - 28) ** 2 + (z + 32) ** 2 < 225
      const density = grove ? 0.24 : noise(seed + 120, x, z, 34) + noise(seed + 121, x, z, 13) * 0.38
      if (hash(seed + 73, x, z) > 0.055 + 0.64 * fade(-0.35, 0.45, density)) continue
      const y = surface(seed, x, z)
      const biome = climate(seed, x, z, y)
      if (biome !== 1 && biome !== 29) continue
      const log =
        biome === 29 || y > 75 || noise(seed + 56, x, z, 58) > 0.58
          ? 21
          : hash(seed + 79, x, z) < (grove ? 0.66 : 0.24)
            ? 19
            : 4
      tree(data, x - x0, z - z0, y, log, hash(seed + 75, x, z))
    }
  if (seed === 12345 && abs(x0) <= 16 && abs(z0) <= 16) {
    for (const [x, z, id] of [
      [-10, -4, 4],
      [10, -5, 19]
    ]) {
      tree(data, x - x0, z - z0, surface(seed, x, z), id, 0.95)
    }
  }
}

export function generate(seed, cx, cz, flat = false) {
  const data = new Uint8Array(16 * 16 * 256)
  data.fill(18, 0, 256)
  if (flat) {
    data.fill(3, 256, 256 * (SEA + 1))
    data.fill(2, 256 * (SEA + 1), 256 * (SEA + 4))
    data.fill(1, 256 * (SEA + 4), 256 * (SEA + 5))
    return data
  }
  const x0 = cx * 16,
    z0 = cz * 16
  for (let i = 0; i < 256; i++) {
    const x = x0 + (i & 15),
      z = z0 + (i >> 4)
    const y = surface(seed, x, z)
    const type = climate(seed, x, z, y)
    stoneColumn(data, seed, x, z, i, y - 4)
    caves(data, seed, x, z, i, y)
    data[i + (y - 3) * 256] = type === 7 ? 28 : type === 3 ? 3 : 2
    data[i + (y - 2) * 256] = data[i + (y - 1) * 256] = type === 1 || type === 29 ? 2 : type
    data[i + y * 256] = type
    for (let j = y + 1; j <= SEA; j++) data[i + j * 256] = 6
    if (abs(x) <= 1 && abs(z) <= 1) continue
    const roll = hash(seed + 52, x, z)
    if (type === 1 && roll < 0.17) {
      const field = noise(seed + 86, x, z, 8)
      const flower = roll < 0.016 + 0.063 * abs(field)
      data[i + 256 * (y + 1)] = roll < 0.002 ? 30 : flower ? (field > 0.1 ? 23 : 24) : 25
    }
    if (type === 7 && y > SEA + 2 && roll < 0.012) {
      const height = 1 + floor(roll * 250)
      for (let j = 1; j <= height; j++) data[i + (y + j) * 256] = 26
    }
  }
  woodland(data, seed, x0, z0)
  if (seed === 12345) cabin(data, x0, z0)
  return data
}

// A small, editable lake house in the starter valley.
function cabin(data, x0, z0) {
  if (x0 > 16 || x0 < 0 || z0 < -32 || z0 > 0) return
  for (let i = 0; i < 256; i++) {
    const x = x0 + (i & 15) - 15,
      z = z0 + (i >> 4) + 22
    const a = abs(x),
      b = abs(z)
    const put = (y, id) => (data[y * 256 + i] = id)
    if (a <= 5 && b <= 5) {
      const roof = 73 - a
      if (a <= 4 && b <= 4) {
        for (let y = 58; y < 63; y++) put(y, 8)
        put(63, 9)
        for (let y = 64; y < roof; y++) {
          const frame = a === 4 && b === 4
          const wall = a === 4 || b === 4
          const window = y === 65 || y === 66
          let id = wall ? (frame ? 4 : 9) : 0
          if (wall && !frame && window && (a === 2 || b === 2 || b === 1)) id = 10
          if (z === 4 && a === 0 && y < 67) id = 0
          if (x === -4 && b === 0 && y < 67) id = 0
          if (b === 4 && y === 70 && a === 0) id = 43
          put(y, id)
        }
      }
      put(roof, a === 5 || b === 5 ? 36 : 11)
      if (x === 2 && z === -2) for (let y = 64; y <= 74; y++) put(y, 33)
    }
    if ((x >= -7 && x <= 1 && z >= 5 && z <= 6) || (x >= -7 && x <= -5 && z >= -1 && z < 5)) {
      put(63, 9)
      if ((x === -7 && z % 3 === 0) || (x === 1 && z === 6)) {
        for (let y = 57; y <= 64; y++) put(y, 4)
        if (z === 6) put(65, 32)
      }
    }
    if (z > 6 && z <= 9 && abs(x) < 2) put(70 - z, 9)
  }
}
