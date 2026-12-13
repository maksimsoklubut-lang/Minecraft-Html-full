import { isPlant } from './blocks.js'
const { floor, abs } = Math

// Traverse every cell between the two points. A thin corner still blocks
// contact even when player and spirit stand almost next to each other.
export function visible(get, x, y, z, tx, ty, tz) {
  let a = floor(x),
    b = floor(y),
    c = floor(z)
  const dx = tx - x,
    dy = ty - y,
    dz = tz - z
  const sx = dx < 0 ? -1 : 1,
    sy = dy < 0 ? -1 : 1,
    sz = dz < 0 ? -1 : 1
  const ix = 1 / abs(dx),
    iy = 1 / abs(dy),
    iz = 1 / abs(dz)
  let u = dx ? (sx > 0 ? a + 1 - x : x - a) * ix : Infinity
  let v = dy ? (sy > 0 ? b + 1 - y : y - b) * iy : Infinity
  let w = dz ? (sz > 0 ? c + 1 - z : z - c) * iz : Infinity
  while (Math.min(u, v, w) < 1) {
    if (u <= v && u <= w) {
      a += sx
      u += ix
    } else if (v <= w) {
      b += sy
      v += iy
    } else {
      c += sz
      w += iz
    }
    const id = get(a, b, c)
    if (id !== 0 && !isPlant(id) && id !== 6) return false
  }
  return true
}
