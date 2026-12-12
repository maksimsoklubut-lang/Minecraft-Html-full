// Both renderers use the same light centers. Protection always considers all
// nearby sources even when more lights exist than the renderer can display.
export const LIGHT_LIMIT = 4
export const LIGHT_RADIUS = 6
const VIEW_RANGE = 32
const emitters = [32, 43]
const distance2 = (p, x, y, z) => (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2

export class Lamps {
  constructor() {
    this.byChunk = new Map()
    this.distances = new Float64Array(LIGHT_LIMIT)
    this.visible = []
  }

  load(c) {
    // Index the final voxel data once, after applying saved edits.
    this.unload(c)
    for (const id of emitters) {
      for (let i = c.data.indexOf(id); i !== -1; i = c.data.indexOf(id, i + 1)) this.edit(c, i, id)
    }
  }

  edit(c, i, id) {
    let points = this.byChunk.get(c.key)
    if (emitters.includes(id)) {
      if (!points) this.byChunk.set(c.key, (points = new Map()))
      points.set(i, {
        x: c.cx * 16 + (i & 15) + 0.5,
        y: (i >> 8) + 0.5,
        z: c.cz * 16 + ((i >> 4) & 15) + 0.5
      })
    } else {
      if (!points?.delete(i)) return
      if (!points.size) this.byChunk.delete(c.key)
    }
    this.x = undefined
  }

  unload(c) {
    if (this.byChunk.delete(c.key)) this.x = undefined
  }

  clear() {
    this.byChunk.clear()
    this.visible.length = 0
    this.x = undefined
  }

  protects(x, y, z) {
    if (!this.byChunk.size) return false
    const r = LIGHT_RADIUS
    // At most four chunk lookups, even for a world filled with lamps.
    for (let i = Math.floor((x - r) / 16); i <= Math.floor((x + r) / 16); i++)
      for (let j = Math.floor((z - r) / 16); j <= Math.floor((z + r) / 16); j++) {
        const points = this.byChunk.get(i + ',' + j)
        if (!points) continue
        for (const p of points.values()) if (distance2(p, x, y, z) <= r * r) return true
      }
    return false
  }

  // The returned array is reused every frame. Maintain the nearest four
  // incrementally, avoiding a sort or temporary list for dense builds.
  nearest(x, y, z) {
    const { visible, distances } = this
    if (this.x === x && this.y === y && this.z === z) return visible
    this.x = x
    this.y = y
    this.z = z
    visible.length = 0
    if (!this.byChunk.size) return visible
    const cx = Math.floor(x / 16),
      cz = Math.floor(z / 16)
    for (let i = cx - 2; i <= cx + 2; i++)
      for (let j = cz - 2; j <= cz + 2; j++) {
        const points = this.byChunk.get(i + ',' + j)
        if (!points) continue
        for (const p of points.values()) {
          const d = distance2(p, x, y, z)
          if (d > VIEW_RANGE ** 2) continue
          let k = visible.length
          while (k && d < distances[k - 1]) k--
          if (k === LIGHT_LIMIT) continue
          for (let m = Math.min(visible.length, LIGHT_LIMIT - 1); m > k; m--) {
            visible[m] = visible[m - 1]
            distances[m] = distances[m - 1]
          }
          visible[k] = p
          distances[k] = d
        }
      }
    return visible
  }
}
