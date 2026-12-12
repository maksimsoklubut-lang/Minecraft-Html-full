import { duskShape } from './dusk-shape.js'

const near = 0.035

// Project just the visible faces of each box into the software world's image.
// 1/z varies linearly across a projected plane, including oblique side faces.
export class DuskLite {
  visible = []
  corners = new Float64Array(8 * 3)
  polygon = new Float64Array(5 * 3)

  prepare(mobs, player, image, focal, range) {
    this.visible.length = 0
    const a = Math.sin(player.yaw),
      b = Math.cos(player.yaw)
    const p = Math.sin(player.pitch),
      q = Math.cos(player.pitch)
    const halfX = image.width / (2 * focal),
      halfY = image.height / (2 * focal)
    // The full animated silhouette fits a sphere about the middle of the body.
    const padX = 1.15 * Math.hypot(1, halfX),
      padY = 1.15 * Math.hypot(1, halfY)
    for (const mob of mobs) {
      const x = mob.x - player.x,
        y = mob.y + 0.75 - player.eyeY,
        z = mob.z - player.z
      const forward = -a * x - b * z
      const depth = q * forward + p * y
      if (depth < -1.15 || x * x + y * y + z * z >= range * range) continue
      if (Math.abs(b * x - a * z) > depth * halfX + padX) continue
      if (Math.abs(q * y - p * forward) > depth * halfY + padY) continue
      this.visible.push(mob)
    }
    if (!this.visible.length) return null
    this.player = player
    this.image = image
    this.focal = focal
    this.range = range
    this.p = p
    this.q = q
    const size = image.width * image.height
    if (this.depth?.length !== size) this.depth = new Float32Array(size)
    return this.depth
  }

  draw(clock, fogR, fogG, fogB) {
    const { player } = this
    for (const mob of this.visible) {
      // Work in the creature's local axes. All parts share a single yaw.
      const a = Math.sin(mob.yaw),
        b = Math.cos(mob.yaw)
      const x = player.x - mob.x,
        z = player.z - mob.z
      this.ox = b * x - a * z
      this.oy = player.eyeY - mob.y
      this.oz = a * x + b * z
      this.sin = Math.sin(player.yaw - mob.yaw)
      this.cos = Math.cos(player.yaw - mob.yaw)
      const fog = Math.max(0, (Math.hypot(x, this.oy - 0.75, z) / this.range - 0.48) / 0.52)
      this.visibility = 1 - fog
      this.fogR = fogR * fog
      this.fogG = fogG * fog
      this.fogB = fogB * fog
      duskShape(mob, clock, this.box)
    }
  }

  box = (color, x, y, z, w, h, d) => {
    const { p, q, sin, cos, corners } = this
    x -= this.ox + w / 2
    y -= this.oy + h / 2
    z -= this.oz + d / 2
    // Each bit selects an endpoint on one axis. Store camera space positions
    // until clipping so that a corner behind the eye never flips the face.
    for (let i = 0; i < 8; i++) {
      const u = i & 1 ? x + w : x
      const v = i & 2 ? y + h : y
      const s = i & 4 ? z + d : z
      const forward = -sin * u - cos * s
      corners[3 * i] = cos * u - sin * s
      corners[3 * i + 1] = q * v - p * forward
      corners[3 * i + 2] = q * forward + p * v
    }
    if (x > 0) this.face(0, 2, 6, 4, color, 0.82)
    else if (x + w < 0) this.face(1, 3, 7, 5, color, 0.75)
    if (y > 0) this.face(0, 1, 5, 4, color, 0.65)
    else if (y + h < 0) this.face(2, 3, 7, 6, color, 1)
    if (z > 0) this.face(0, 1, 3, 2, color, 0.8)
    else if (z + d < 0) this.face(4, 5, 7, 6, color, 0.96)
  }

  face(a, b, c, d, color, shade) {
    const { width, height, data } = this.image
    const { corners, polygon, depth, focal } = this
    // Clip the quad against the near plane. A clipped face has at most five
    // vertices. Offset by half a pixel to match the DDA's center samples.
    let n = 0,
      prev = d * 3
    for (let i = 0; i < 4; i++) {
      const cur = (i === 0 ? a : i === 1 ? b : i === 2 ? c : d) * 3
      const z = corners[cur + 2],
        prevZ = corners[prev + 2]
      const inside = z >= near,
        wasInside = prevZ >= near
      if (inside !== wasInside) {
        const t = (near - prevZ) / (z - prevZ)
        polygon[n++] = corners[prev] + t * (corners[cur] - corners[prev])
        polygon[n++] = corners[prev + 1] + t * (corners[cur + 1] - corners[prev + 1])
        polygon[n++] = near
      }
      if (inside) {
        polygon[n++] = corners[cur]
        polygon[n++] = corners[cur + 1]
        polygon[n++] = z
      }
      prev = cur
    }
    if (n < 9) return
    let minY = height,
      maxY = 0
    for (let i = 0; i < n; i += 3) {
      const inv = 1 / polygon[i + 2]
      polygon[i] = (width - 1) / 2 + focal * polygon[i] * inv
      const y = (height - 1) / 2 - focal * polygon[i + 1] * inv
      polygon[i + 1] = y
      polygon[i + 2] = inv
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
    }
    shade *= this.visibility
    const red = (color >> 16) * shade + this.fogR
    const green = ((color >> 8) & 255) * shade + this.fogG
    const blue = (color & 255) * shade + this.fogB
    for (let y = Math.max(0, Math.ceil(minY)); y < Math.min(height, maxY); y++) {
      let left = Infinity,
        right = -Infinity,
        start = 0,
        end = 0
      for (let i = 0, j = n - 3; i < n; j = i, i += 3) {
        const y0 = polygon[j + 1],
          y1 = polygon[i + 1]
        if (y < Math.min(y0, y1) || y >= Math.max(y0, y1)) continue
        const t = (y - y0) / (y1 - y0)
        const x = polygon[j] + t * (polygon[i] - polygon[j])
        const inv = polygon[j + 2] + t * (polygon[i + 2] - polygon[j + 2])
        if (x < left) {
          left = x
          start = inv
        }
        if (x > right) {
          right = x
          end = inv
        }
      }
      const first = Math.max(0, Math.ceil(left)),
        last = Math.min(width, Math.ceil(right))
      if (first >= last) continue
      const step = (end - start) / (right - left)
      let inv = start + (first - left) * step
      for (let i = y * width + first; i < y * width + last; i++, inv += step) {
        if (inv <= depth[i]) continue
        depth[i] = inv
        data[i * 4] = red
        data[i * 4 + 1] = green
        data[i * 4 + 2] = blue
      }
    }
  }
}
