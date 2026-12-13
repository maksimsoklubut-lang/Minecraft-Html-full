import { RENDER_LIMIT as LIMIT } from './loot.js'
import { blocks, isPlant } from './blocks.js'

// Build a small isometric view from the same atlas as the terrain. Cache it
// per block type, so a pile of stone needs only one shaded thumbnail.
function sprite(texture, id) {
  const block = blocks[id]
  const flat = block.item || isPlant(id)
  const size = flat ? 16 : 32
  const pixels = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let tile = block.side,
        u = x,
        v = y,
        shade = 1
      if (!flat) {
        const half = (x - 15.5) * 0.5
        const rise = Math.abs(half)
        const row = y + 0.5
        if (row < rise || row >= 32 - rise) continue
        if (row < 16 - rise) {
          tile = block.top
          u = Math.floor(row + half)
          v = Math.floor(row - half)
        } else {
          u = x & 15
          v = Math.floor(row - 16 + rise)
          shade = x < 16 ? 0.95 : 0.74
        }
      }
      const from = 4 * (16 * (tile & 15) + u + 256 * (16 * (tile >> 4) + v))
      const to = 4 * (y * size + x)
      pixels[to] = texture[from] * shade
      pixels[to + 1] = texture[from + 1] * shade
      pixels[to + 2] = texture[from + 2] * shade
      pixels[to + 3] = texture[from + 3]
    }
  }
  return { width: size, height: size, pixels }
}

// Match the outlined gold chevron used by the WebGL renderer.
function chevron() {
  const width = 13,
    height = 9
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = Math.abs(x - 6),
        row = 8 - y - Math.floor(dx * 0.75)
      if (row < 0 || row > 4) continue
      const color = dx === 6 || row === 0 || row === 4 ? 0x3c230f : row > 2 ? 0xfff9ba : 0xffbd20
      const i = 4 * (y * width + x)
      pixels[i] = color >> 16
      pixels[i + 1] = (color >> 8) & 255
      pixels[i + 2] = color & 255
      pixels[i + 3] = 255
    }
  }
  return { width, height, pixels }
}

export class LootLite {
  constructor(texture) {
    this.texture = texture
    this.sprites = [chevron()]
    // Six numbers per projected sprite, at most two sprites per drop.
    this.batch = new Float64Array(LIMIT * 2 * 6)
  }

  prepare(loot, player, image, focal, range, clock) {
    this.count = 0
    this.image = image
    this.focal = focal
    const a = Math.sin(player.yaw),
      b = Math.cos(player.yaw)
    this.p = Math.sin(player.pitch)
    this.q = Math.cos(player.pitch)
    for (let i = 0; i < loot.length && i < LIMIT; i++) {
      const item = loot[i]
      const x = item.x - player.x,
        z = item.z - player.z
      const pack = !!item.items
      const y = item.y - player.eyeY
      const distance = Math.hypot(x, y + 0.4, z)
      if (distance >= range) continue
      const fog = Math.max(0, (distance / range - 0.48) / 0.52)
      const right = b * x - a * z,
        forward = -a * x - b * z
      const bob = Math.sin(clock * 2.8 + item.x * 2.7 + item.z * 1.83) * 0.05
      this.project(
        pack ? 63 : item.id,
        right,
        y + bob + (pack ? 0.5 : 0.36),
        forward,
        pack ? 0.74 : 0.46,
        fog
      )
      if (pack) this.project(0, right, y + 1.12 + bob, forward, 0.46, fog)
    }
    return this.count > 0
  }

  project(id, right, up, forward, size, fog) {
    const { width, height } = this.image
    const z = this.q * forward + this.p * up
    if (z < 0.08) return
    const scale = this.focal / z
    const span = scale * size
    const left = (width - 1 - span) * 0.5 + right * scale
    const top = (height - 1 - span * (id ? 1 : 9 / 13)) * 0.5 - (this.q * up - this.p * forward) * scale
    if (left + span <= 0 || left >= width || top + span <= 0 || top >= height) return
    const batch = this.batch
    batch[this.count++] = id
    batch[this.count++] = left
    batch[this.count++] = top
    batch[this.count++] = span
    batch[this.count++] = 1 / z
    batch[this.count++] = fog
  }

  // Only visit each sprite's clipped rectangle. Transparent texels leave
  // both the color and the shared inverse-depth buffer untouched.
  draw(depth, fogR, fogG, fogB) {
    const { width, height, data } = this.image
    const batch = this.batch
    for (let k = 0; k < this.count; k += 6) {
      const id = batch[k],
        left = batch[k + 1],
        top = batch[k + 2],
        span = batch[k + 3],
        inv = batch[k + 4],
        fog = batch[k + 5]
      const source = (this.sprites[id] ??= sprite(this.texture, id))
      const step = source.width / span
      const x0 = Math.max(0, Math.ceil(left)),
        x1 = Math.min(width, Math.ceil(left + span))
      const y0 = Math.max(0, Math.ceil(top)),
        y1 = Math.min(height, Math.ceil(top + source.height / step))
      const shade = (1 - fog) * (id ? 1.1 : 1)
      for (let y = y0; y < y1; y++) {
        const row = Math.floor((y - top) * step) * source.width
        let i = y * width + x0
        for (let x = x0; x < x1; x++, i++) {
          if (inv <= depth[i]) continue
          const j = (row + Math.floor((x - left) * step)) * 4
          if (source.pixels[j + 3] < 110) continue
          depth[i] = inv
          data[4 * i] = source.pixels[j] * shade + fog * fogR
          data[4 * i + 1] = source.pixels[j + 1] * shade + fog * fogG
          data[4 * i + 2] = source.pixels[j + 2] * shade + fog * fogB
        }
      }
    }
  }
}
