import { isPlant } from './blocks.js'
import { add, durability } from './items.js'
import { visible } from './sight.js'
import { syncBelt } from './survival.js'

const { abs, sin, cos, floor, min, max } = Math
export const DROP_LIMIT = 192
export const PACK_LIMIT = 32
export const RENDER_LIMIT = 96
const RADIUS = 24
const PICKUP = 1.45
const solid = (id) => id !== 0 && id !== 6 && !isPlant(id)
const distance2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2
const byDistance = (player) => (a, b) => distance2(player, a) - distance2(player, b)

// Use small swept steps while moving. Resting items check their support at
// a lower rate, so digging under a pile still makes the whole pile fall.
function move(d, v, dt, get) {
  const block = get(floor(d.x), floor(d.y), floor(d.z))
  if (block === -1) return
  if (solid(block)) {
    // A block was placed over a drop. Lift it onto the new surface.
    d.y = floor(d.y) + 1
    v.y = 0
    return
  }
  const steps = max(1, Math.ceil(dt * 40))
  const step = dt / steps
  for (let i = 0; i < steps; i++) {
    const x = d.x + step * v.x,
      z = d.z + step * v.z
    if (v.x || v.z) {
      const X = floor(x),
        Z = floor(z),
        Y = floor(d.y)
      if (solid(get(X, Y, Z)) || solid(get(floor(d.x), Y, Z)) || solid(get(X, Y, floor(d.z)))) {
        v.x = v.z = 0
      } else {
        d.x = x
        d.z = z
      }
    }
    const a = floor(d.x),
      c = floor(d.z)
    const water = get(a, floor(d.y), c) === 6
    v.y = water ? min(1.7, v.y + step * 32) : max(-18, v.y - step * 22)
    if (water) {
      v.x *= 0.86
      v.z *= 0.86
    }
    const y = d.y + step * v.y
    if (water && y > d.y && get(a, floor(y), c) === 0) {
      d.y = floor(y) - 0.02
      v.y = v.x = v.z = 0
      return
    }
    if (solid(get(a, floor(y), c))) {
      if (v.y <= 0) {
        d.y = floor(y) + 1
        v.x = v.y = v.z = 0
        return
      }
      v.y = 0
    } else d.y = min(300, max(0, y))
  }
}

function collect(pack, stack) {
  const before = stack.count
  stack.count = add(pack, stack.id, before, stack.wear)
  return before - stack.count
}

// Permanent ground items are saved by position. Motion is transient, so
// reloading mid-throw resumes gravity without replaying the throw.
export class GroundItems {
  constructor(w, world) {
    this.w = w
    this.world = world
    w.keepInventory ??= true
    w.drops ??= []
    w.lostPacks ??= []
    this.visible = []
    this.motion = new WeakMap()
    this.untilCheck = 0
    this.nearest = null
    this.full = false
    this.focus = null
  }

  room(count = 1) {
    return this.w.drops.length + count <= DROP_LIMIT
  }
  // Deploy loot only after the operation that created it has succeeded.
  leave(stack, x, y, z) {
    if (!this.room()) return false
    this.w.drops.push({ ...stack, x, y, z, delay: 0 })
    this.untilCheck = 0
    return true
  }
  toss(player, index, all = false) {
    const stack = this.w.pack[index]
    if (!stack) return 'Empty slot'
    if (!this.room()) return 'Pick up some dropped items first'
    const count = all ? stack.count : 1
    const d = {
      id: stack.id,
      count,
      wear: stack.wear,
      x: player.x,
      y: min(300, player.y + 1.02),
      z: player.z,
      delay: 1.2
    }
    const x = d.x - sin(player.yaw) * 0.45,
      z = d.z - cos(player.yaw) * 0.45
    if (visible(this.world.get, d.x, d.y, d.z, x, d.y, z)) {
      d.x = x
      d.z = z
    }
    const speed = 4.4 * cos(player.pitch * 0.6)
    this.motion.set(d, {
      x: -sin(player.yaw) * speed,
      y: 1.95 + sin(player.pitch) * 2.1,
      z: -cos(player.yaw) * speed
    })
    this.w.drops.push(d)
    stack.count -= count
    if (!stack.count) this.w.pack[index] = null
    syncBelt(this.w)
    return null
  }
  // Called before saving the death screen. A second visit with no items
  // cannot duplicate the contents. Never overwrite an older backpack.
  onDeath(player) {
    const w = this.w
    if (w.keepInventory || w.lostPacks.length >= PACK_LIMIT) return null
    const items = w.pack.filter(Boolean)
    if (!items.length) return null
    const { x, y, z } = player
    const bag = { x, y, z, items }
    w.lostPacks.push(bag)
    w.pack.fill(null)
    syncBelt(w)
    return bag
  }

  // Combine only in the same air/water cell. Tools keep individual wear.
  merge(d, cells) {
    if (d.items || d.delay || durability(d.id) || d.count === 64) return
    const k = [d.id, floor(d.x), floor(d.y), floor(d.z)].join(',')
    const other = cells.get(k)
    if (other) {
      const n = min(d.count, 64 - other.count)
      other.count += n
      d.count -= n
      if (!d.count) return
    }
    cells.set(k, d)
  }
  update(dt, player) {
    const { drops, lostPacks, pack } = this.w
    const { get } = this.world
    this.visible.length = 0
    this.nearest = this.focus = null
    if (!drops.length && !lostPacks.length) {
      this.full = false
      return null
    }
    this.untilCheck -= dt
    const check = this.untilCheck <= 0
    if (check) this.untilCheck = 0.14
    let full = false,
      received = 0,
      kind = 0,
      recovered = false
    const cells = check && drops.length > 1 ? new Map() : null
    const s = sin(player.yaw),
      c = cos(player.yaw),
      p = sin(player.pitch),
      q = cos(player.pitch)
    let focusDist = 6
    // Reclaim death packs before loose items compete for the same space.
    for (const entries of [lostPacks, drops]) {
      for (let i = entries.length - 1; i >= 0; i--) {
        const d = entries[i]
        if (abs(d.x - player.x) > RADIUS || abs(d.z - player.z) > RADIUS) continue
        if (!d.items) d.delay = max(0, d.delay - dt)
        let v = this.motion.get(d)
        if (!v) {
          v = { x: 0, y: 0, z: 0 }
          this.motion.set(d, v)
        }
        if (check || v.x || v.y || v.z) move(d, v, dt, get)
        const dx = d.x - player.x,
          dz = d.z - player.z
        const reach = dx * dx + dz * dz
        if (reach > RADIUS * RADIUS) continue
        const h = d.y + 0.3
        if (
          check &&
          !d.delay &&
          reach <= PICKUP * PICKUP &&
          h >= player.y - 0.65 &&
          h <= player.y + 1.95 &&
          visible(get, player.x, player.y + 1, player.z, d.x, h, d.z)
        ) {
          if (d.items) {
            for (let j = 0; j < d.items.length;) {
              const stack = d.items[j]
              const n = collect(pack, stack)
              if (n) {
                recovered = true
                received += n
              }
              if (!stack.count) d.items.splice(j, 1)
              else j++
            }
          } else {
            const n = collect(pack, d)
            if (n) {
              kind = received && kind !== d.id ? -1 : d.id
              received += n
            }
          }
          if (d.items ? d.items.length === 0 : d.count === 0) {
            entries.splice(i, 1)
            continue
          }
          full = true
        }
        if (cells && !v.x && !v.z && !v.y) {
          this.merge(d, cells)
          if (d.count === 0) {
            entries.splice(i, 1)
            continue
          }
        }
        if (abs(d.y - player.y) > RADIUS) continue
        this.visible.push(d)
        const height = h - player.eyeY
        const forward = -(s * dx + c * dz) * q + p * height
        if (
          forward > 0 &&
          forward < focusDist &&
          reach + height * height - forward * forward < 0.35 ** 2 &&
          visible(get, player.x, player.eyeY, player.z, d.x, h, d.z)
        ) {
          this.focus = d
          focusDist = forward
        }
      }
    }
    for (const bag of lostPacks)
      if (!this.nearest || distance2(bag, player) < distance2(this.nearest, player)) this.nearest = bag
    if (this.visible.length > RENDER_LIMIT) {
      this.visible.sort(byDistance(player))
      this.visible.length = RENDER_LIMIT
    }
    const warn = check && full && !this.full
    if (check) this.full = full
    if (received) syncBelt(this.w)
    return received || warn ? { received, kind, recovered, full } : null
  }
}

// A compass needle points toward the nearest lost pack. Steep vertical
// offsets get a separate hint for caves, cliffs and underwater recoveries.
export function bearing(player, bag) {
  const dx = bag.x - player.x,
    dz = bag.z - player.z
  const side = dx * cos(player.yaw) - dz * sin(player.yaw)
  const ahead = -dx * sin(player.yaw) - dz * cos(player.yaw)
  const angle = Math.round((Math.atan2(side, ahead) * 180) / Math.PI)
  const height = Math.round(bag.y - player.y)
  return { angle, height, distance: Math.round(Math.sqrt(distance2(player, bag))) }
}
