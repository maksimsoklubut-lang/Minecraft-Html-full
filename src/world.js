// One in-flight job per worker. Rebuild the priority list on movement,
// not each frame. Retain one data-only chunk around the visible radius.
import * as T from '../vendor/three.js'
import { installTiling } from './mesh.js'

function geometry({ position, color, uv, index }) {
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(position, 3))
  geo.setAttribute('color', new T.BufferAttribute(color, 3))
  geo.setAttribute('uv', new T.BufferAttribute(uv, 2))
  geo.setIndex(new T.BufferAttribute(index, 1))
  geo.computeBoundingSphere()
  return geo
}
const neighbors = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
]
const key = (x, z) => x + ',' + z
const chunk = (n) => Math.floor(n / 16)
const local = (x, y, z) => y * 256 + (z & 15) * 16 + (x & 15)
export class World {
  constructor(scene, atlas, record, onError) {
    this.scene = scene
    this.record = record
    this.chunks = new Map()
    this.queue = []
    this.dirty = new Set()
    // Natural terrain never falls below y=37. Caves end by y=61.
    // Once a loaded chunk is excavated at those depths, show all caves.
    this.excavated = new Set(
      Object.entries(record.edits)
        .filter(([, edits]) => Object.keys(edits).some((i) => i < 63 * 256))
        .map(([k]) => k)
    )
    this.solid = new T.MeshBasicMaterial({ map: atlas, vertexColors: true, alphaTest: 0.45 })
    this.water = new T.MeshBasicMaterial({
      map: atlas,
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      side: T.DoubleSide,
      depthWrite: false
    })
    this.water.forceSinglePass = true
    installTiling(this.solid)
    this.waterFrame = { value: 0 }
    installTiling(this.water, this.waterFrame)
    this.workers = Array.from(
      { length: Math.min(3, Math.max(1, (navigator.hardwareConcurrency || 3) - 1)) },
      () => {
        const worker = new Worker(globalThis.mossvaleWorker ?? new URL('./worker.js', import.meta.url), {
          type: 'module'
        })
        worker.onerror = onError
        worker.onmessage = ({ data }) => {
          const c = worker.job
          worker.job = null
          c.busy = false
          if (this.chunks.get(c.key) === c) {
            if (data.type === 'gen') {
              c.data = data.data
              for (const [i, id] of Object.entries(this.record.edits[c.key] || {})) c.data[i] = id
            } else if (!this.dirty.has(c)) {
              this.removeMeshes(c)
              for (const part of ['solid', 'water']) {
                if (!data[part].index.length) continue
                const mesh = new T.Mesh(geometry(data[part]), this[part])
                if (part === 'solid') {
                  mesh.userData.surfaceCount = data.surfaceCount
                  if (!this.showDeep) mesh.geometry.setDrawRange(0, data.surfaceCount)
                }
                mesh.position.set(c.cx * 16, 0, c.cz * 16)
                mesh.updateMatrix()
                mesh.matrixAutoUpdate = false
                c.parts.push(mesh)
                scene.add(mesh)
              }
              c.ready = true
            }
          }
          this.pump()
        }
        return worker
      }
    )
  }
  get = (x, y, z) => {
    if (y < 0) return 18
    if (y >= 256) return 0
    return this.chunks.get(key(chunk(x), chunk(z)))?.data?.[local(x, y, z)] ?? -1
  }
  set(x, y, z, id) {
    const c = this.chunks.get(key(chunk(x), chunk(z)))
    if (!c?.data || y < 0 || y >= 256) return false
    const i = local(x, y, z)
    if (c.data[i] === id) return false
    c.data[i] = id
    const edits = (this.record.edits[c.key] ??= {})
    edits[i] = id
    if (y < 63 && !this.excavated.has(c.key)) {
      this.excavated.add(c.key)
      this.setDepth(true)
    }
    this.dirty.add(c)
    for (const [a, b] of neighbors) {
      const other = this.chunks.get(key(chunk(x + a), chunk(z + b)))
      if (other?.data) this.dirty.add(other)
    }
    this.pump()
    return true
  }
  removeMeshes(c) {
    for (const mesh of c.parts) {
      this.scene.remove(mesh)
      mesh.geometry.dispose()
    }
    c.parts = []
  }
  setDepth(all) {
    if (all === this.showDeep) return
    this.showDeep = all
    for (const c of this.chunks.values()) {
      for (const part of c.parts)
        if (part.material === this.solid) {
          part.geometry.setDrawRange(0, all ? Infinity : part.userData.surfaceCount)
        }
    }
  }
  move(x, z, radius, eyeY = 80) {
    const below = eyeY <= 62
    x = chunk(x)
    z = chunk(z)
    if (x === this.x && z === this.z && radius === this.radius && below === this.below) return
    this.below = below
    Object.assign(this, { x, z, radius })
    for (const c of this.chunks.values()) {
      if (Math.hypot(c.cx - x, c.cz - z) > radius + 1.6) {
        this.removeMeshes(c)
        this.dirty.delete(c)
        this.chunks.delete(c.key)
      }
    }
    const limit = radius + 1
    for (let i = -limit; i <= limit; i++)
      for (let j = -limit; j <= limit; j++) {
        const d = Math.hypot(i, j)
        if (d > radius + 1.6) continue
        const cx = x + i,
          cz = z + j,
          k = key(cx, cz)
        if (!this.chunks.has(k)) this.chunks.set(k, { key: k, cx, cz, parts: [] })
        const c = this.chunks.get(k)
        c.dist = d
        c.visible = d <= radius + 0.6
      }
    this.setDepth(below || [...this.chunks.keys()].some((k) => this.excavated.has(k)))
    this.queue = [...this.chunks.values()].sort((a, b) => a.dist - b.dist)
    this.pump()
  }
  pump() {
    for (const w of this.workers) {
      if (w.job) continue
      let c
      for (const item of this.dirty)
        if (!item.busy && item.data) {
          c = item
          break
        }
      if (!c)
        c = this.queue.find(
          (t) =>
            !t.busy &&
            (!t.data ||
              (!t.ready &&
                t.visible &&
                neighbors.every(([i, j]) => this.chunks.get(key(t.cx + i, t.cz + j))?.data)))
        )
      if (!c) break
      w.job = c
      c.busy = true
      const { cx, cz, key: k } = c
      if (!c.data) {
        const { seed, flat } = this.record
        w.postMessage({ type: 'gen', key: k, cx, cz, seed, flat })
      } else {
        this.dirty.delete(c)
        const at = (i, j) => this.chunks.get(key(cx + i, cz + j))?.data
        w.postMessage({
          type: 'mesh',
          key: k,
          data: c.data,
          west: at(-1, 0),
          east: at(1, 0),
          north: at(0, -1),
          south: at(0, 1)
        })
      }
    }
  }
  progress(r = this.radius) {
    let done = 0,
      total = 0
    for (const c of this.queue)
      if (c.visible && c.dist <= r + 0.6) {
        total++
        if (c.ready) done++
      }
    return done / (total || 1)
  }
  dispose() {
    for (const w of this.workers) w.terminate()
    for (const c of this.chunks.values()) this.removeMeshes(c)
    this.solid.dispose()
    this.water.dispose()
  }
}
