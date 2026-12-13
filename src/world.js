// One in-flight job per worker. Rebuild the priority list on movement,
// not each frame. Retain one data-only chunk around the visible radius.
import * as T from '../vendor/three.js'
import { isPlant } from './blocks.js'
import { runJob } from './jobs.js'
import { Lamps, LIGHT_LIMIT } from './lamps.js'
import { editRoof, roofAt } from './roofs.js'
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
    this.lamps = new Lamps()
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
    this.lampUniforms = {
      lampCenters: { value: new Float32Array(LIGHT_LIMIT * 3) },
      lampCount: { value: 0 }
    }
    installTiling(this.solid, this.lampUniforms)
    this.waterFrame = { value: 0 }
    installTiling(this.water, this.lampUniforms, this.waterFrame)
    this.onError = onError
    this.disposed = false
    this.local = typeof Worker !== 'function'
    this.workers = []
    if (this.local) return
    const count = Math.min(3, Math.max(1, (globalThis.navigator?.hardwareConcurrency || 3) - 1))
    try {
      for (let i = 0; i < count; i++) {
        const worker = new Worker(globalThis.mossvaleWorker ?? new URL('./worker.js', import.meta.url), {
          type: 'module'
        })
        this.workers.push(worker)
        worker.onerror = worker.onmessageerror = (event) => {
          event?.preventDefault?.()
          this.fallback()
        }
        worker.onmessage = ({ data }) => {
          if (this.disposed || this.local) return
          const c = worker.job
          if (!c || data?.key !== c.key || data.type !== (c.data ? 'mesh' : 'gen')) {
            this.fallback()
            return
          }
          clearTimeout(worker.timer)
          worker.job = null
          c.busy = false
          this.complete(c, data)
          this.pump()
        }
      }
    } catch {
      // Security policies and some WebViews reject module workers up front.
      this.fallback()
    }
  }
  stopWorkers() {
    for (const w of this.workers) {
      clearTimeout(w.timer)
      w.terminate()
      const c = w.job
      if (c) {
        c.busy = false
        // A remesh may be for a previously ready chunk. Preserve the edit
        // even though dispatching this job removed it from the dirty set.
        if (c.data && this.chunks.get(c.key) === c) this.dirty.add(c)
      }
    }
    this.workers.length = 0
  }
  fallback() {
    if (this.disposed || this.local) return
    this.local = true
    this.stopWorkers()
    this.pump()
  }
  complete(c, data) {
    if (this.chunks.get(c.key) !== c) return
    if (data.type === 'gen') {
      c.data = data.data
      for (const [i, id] of Object.entries(this.record.edits[c.key] || {})) c.data[i] = id
      this.lamps.load(c)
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
        this.scene.add(mesh)
      }
      c.ready = true
    }
  }
  get = (x, y, z) => {
    if (y < 0) return 18
    if (y >= 256) return 0
    return this.chunks.get(key(chunk(x), chunk(z)))?.data?.[local(x, y, z)] ?? -1
  }
  roof = (x, z) => roofAt(this.chunks, x, z)
  set(x, y, z, id) {
    const c = this.chunks.get(key(chunk(x), chunk(z)))
    if (!c?.data || y < 0 || y >= 256) return false
    const i = local(x, y, z)
    const previous = c.data[i]
    if (previous === id) return false
    c.data[i] = id
    editRoof(c, i, id)
    this.lamps.edit(c, i, id)
    const edits = (this.record.edits[c.key] ??= {})
    edits[i] = id
    if (y < 63 && !this.excavated.has(c.key)) {
      this.excavated.add(c.key)
      this.setDepth(true)
    }
    this.dirty.add(c)
    // Growth changes only a plant's own quads. It neither obscures faces
    // nor alters the skylight sampled across a chunk boundary.
    if (!(isPlant(previous) && isPlant(id))) {
      for (const [a, b] of neighbors) {
        const other = this.chunks.get(key(chunk(x + a), chunk(z + b)))
        if (other?.data) this.dirty.add(other)
      }
    }
    // Workers copy voxel data at dispatch. Coalesce edits from the same
    // tick before sending them. Local jobs already wait for a timer.
    if (this.local) this.pump()
    else if (!this.pendingEdits) {
      this.pendingEdits = true
      queueMicrotask(() => {
        this.pendingEdits = false
        this.pump()
      })
    }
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
    if (this.disposed) return
    const below = eyeY <= 62
    x = chunk(x)
    z = chunk(z)
    if (x === this.x && z === this.z && radius === this.radius && below === this.below) return
    this.below = below
    Object.assign(this, { x, z, radius })
    for (const c of this.chunks.values()) {
      if (Math.hypot(c.cx - x, c.cz - z) > radius + 1.6) {
        this.removeMeshes(c)
        this.lamps.unload(c)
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
  nextChunk() {
    for (const item of this.dirty) if (!item.busy && item.data) return item
    return this.queue.find(
      (t) =>
        !t.busy &&
        (!t.data ||
          (!t.ready &&
            t.visible &&
            neighbors.every(([i, j]) => this.chunks.get(key(t.cx + i, t.cz + j))?.data)))
    )
  }
  job(c) {
    const { cx, cz, key: k } = c
    if (!c.data) {
      const { seed, flat } = this.record
      return { type: 'gen', key: k, cx, cz, seed, flat }
    }
    this.dirty.delete(c)
    const at = (i, j) => this.chunks.get(key(cx + i, cz + j))?.data
    return {
      type: 'mesh',
      key: k,
      data: c.data,
      west: at(-1, 0),
      east: at(1, 0),
      north: at(0, -1),
      south: at(0, 1)
    }
  }
  runSlice() {
    this.sliceTimer = null
    if (this.disposed) return
    // Each job is atomic. Yield to input, rendering and cancellation
    // between small batches, prioritizing the current camera position.
    const deadline = performance.now() + 6
    try {
      do {
        const c = this.nextChunk()
        if (!c) return
        this.complete(c, runJob(this.job(c)))
      } while (!this.disposed && performance.now() < deadline)
    } catch (error) {
      this.onError(error)
      return
    }
    this.pump()
  }
  pump() {
    if (this.disposed) return
    if (this.local) {
      if (this.sliceTimer == null) this.sliceTimer = setTimeout(() => this.runSlice(), 0)
      return
    }
    for (const w of this.workers) {
      if (w.job) continue
      const c = this.nextChunk()
      if (!c) break
      w.job = c
      c.busy = true
      // An unsupported module worker may silently ignore messages.
      w.timer = setTimeout(() => this.fallback(), 5000)
      try {
        w.postMessage(this.job(c))
      } catch {
        this.fallback()
        return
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
    if (this.disposed) return
    this.disposed = true
    clearTimeout(this.sliceTimer)
    this.stopWorkers()
    for (const c of this.chunks.values()) this.removeMeshes(c)
    this.chunks.clear()
    this.dirty.clear()
    this.queue.length = 0
    this.lamps.clear()
    this.solid.dispose()
    this.water.dispose()
  }
}
