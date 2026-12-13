import { Lamps } from './lamps.js'
import { editRoof, roofAt } from './roofs.js'
import { generate } from './terrain.js'

const chunk = (n) => Math.floor(n / 16)
const local = (x, y, z) => y * 256 + (z & 15) * 16 + (x & 15)

// An upward ray can stop once it clears all loaded terrain and builds.
// Scan only during generation or when removing the top occupied layer.
function ceiling(data, from = 255) {
  let i = (from + 1) * 256 - 1
  while (i > 0 && !data[i]) i--
  return i >> 8
}

// The software renderer reads grid directly, without a string or Map lookup
// per ray step. Keep its identity stable while recycling chunks on movement.
export class LiteWorld {
  constructor(record, onError) {
    this.record = record
    this.onError = onError
    this.chunks = new Map()
    this.lamps = new Lamps()
    this.grid = Array(25).fill(null)
    this.queue = []
  }

  get = (x, y, z) => {
    if (y < 0) return 18
    if (y >= 256) return 0
    const u = chunk(x) - this.x + 2
    const v = chunk(z) - this.z + 2
    if (u < 0 || u >= 5 || v < 0 || v >= 5) return -1
    return this.grid[u + v * 5]?.[local(x, y, z)] ?? -1
  }

  roof = (x, z) => roofAt(this.chunks, x, z)

  set(x, y, z, id) {
    if (y < 0 || y >= 256) return false
    const key = chunk(x) + ',' + chunk(z)
    const c = this.chunks.get(key)
    const data = c?.data
    const i = local(x, y, z)
    if (!data || data[i] === id) return false
    data[i] = id
    editRoof(c, i, id)
    this.lamps.edit(c, i, id)
    if (id && y > c.ceiling) {
      c.ceiling = y
      this.ceiling = Math.max(this.ceiling, y)
    } else if (!id && y === c.ceiling) {
      c.ceiling = ceiling(data, y)
      this.refreshCeiling()
    }
    const edits = (this.record.edits[key] ??= {})
    edits[i] = id
    return true
  }

  refreshCeiling() {
    this.ceiling = 0
    for (const c of this.chunks.values()) if (c.ready) this.ceiling = Math.max(this.ceiling, c.ceiling)
  }

  // Software rays need full column data at any eye height.
  move(x, z, radius = 2, eyeY = 80) {
    x = chunk(x)
    z = chunk(z)
    radius = Math.max(0, Math.min(2, Math.floor(radius)))
    if (this.disposed || (x === this.x && z === this.z && radius === this.radius)) return
    this.x = x
    this.z = z
    this.radius = radius
    clearTimeout(this.timer)
    this.queue.length = 0
    this.grid.fill(null)
    for (const c of this.chunks.values()) {
      if (Math.max(Math.abs(c.cx - x), Math.abs(c.cz - z)) > radius) {
        this.lamps.unload(c)
        this.chunks.delete(c.key)
      }
    }
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const cx = x + dx,
          cz = z + dz
        const key = cx + ',' + cz
        let c = this.chunks.get(key)
        if (!c) {
          c = { key, cx, cz, data: null, ready: false }
          this.chunks.set(key, c)
        }
        c.slot = 12 + dx + 5 * dz
        c.dist = Math.hypot(dx, dz)
        this.grid[c.slot] = c.data
        if (!c.ready) this.queue.push(c)
      }
    }
    this.refreshCeiling()
    this.queue.sort((a, b) => b.dist - a.dist)
    this.pump()
  }

  pump() {
    // Limit main-thread work to short bursts, starting with the player's chunk.
    const end = performance.now() + 3
    const { seed, flat, edits } = this.record
    try {
      while (this.queue.length) {
        const c = this.queue.pop()
        const data = generate(seed, c.cx, c.cz, flat)
        for (const [i, id] of Object.entries(edits[c.key] || {})) data[i] = id
        c.ready = true
        this.grid[c.slot] = c.data = data
        this.lamps.load(c)
        c.ceiling = ceiling(data)
        this.ceiling = Math.max(this.ceiling, c.ceiling)
        if (performance.now() >= end) break
      }
    } catch (error) {
      if (!this.onError) throw error
      this.onError(error)
      return
    }
    if (this.queue.length) this.timer = setTimeout(() => this.pump(), 0)
  }

  progress(r = this.radius) {
    let ready = 0,
      total = 0
    for (const c of this.chunks.values()) {
      if (r < this.radius && c.dist > r + 0.6) continue
      total++
      if (c.ready) ready++
    }
    return ready / (total || 1)
  }

  dispose() {
    this.disposed = true
    clearTimeout(this.timer)
    this.queue.length = 0
    this.chunks.clear()
    this.lamps.clear()
    this.grid.fill(null)
  }
}
