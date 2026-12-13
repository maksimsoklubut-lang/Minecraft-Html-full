import { isPlant } from './blocks.js'
import { surface } from './terrain.js'
import { add } from './items.js'
import { syncBelt } from './survival.js'

const { floor, abs, sin, cos, hypot } = Math
export const MAX_MOBS = 4
const directions = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
  [1, -1],
  [1, 1],
  [-1, 1],
  [-1, -1]
]
const passable = (id) => id === 0 || isPlant(id)
const floorBlock = (id) => id > 0 && id !== 6 && id !== 26 && !passable(id)
const walkable = (get, x, y, z) => passable(get(x, y, z)) && passable(get(x, y + 1, z))
export const nightTime = (time) => time >= 0.55 && time < 0.96

// Traverse every cell between the two points. A thin corner still blocks
// contact even when player and spirit stand almost next to each other.
function visible(get, x, y, z, tx, ty, tz) {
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
    if (!passable(id) && id !== 6) return false
  }
  return true
}

function inReach(get, player, mob) {
  return (
    abs(player.y - mob.y) <= 1 &&
    hypot(player.x - mob.x, player.z - mob.z) <= 1.65 &&
    visible(get, mob.x, mob.y + 0.82, mob.z, player.x, player.y + 0.82, player.z)
  )
}

function nextFloor(get, x, y, z) {
  const block = get(x, y, z)
  if (passable(block)) {
    if (!passable(get(x, y + 1, z))) return null
    if (floorBlock(get(x, y - 1, z))) return y
    if (passable(get(x, y - 1, z)) && floorBlock(get(x, y - 2, z))) return y - 1
  } else if (floorBlock(block) && walkable(get, x, y + 1, z)) return y + 1
  return null
}

// Pick a neighboring foothold at most once per step. Check both sides
// before crossing a diagonal to prevent slipping through a closed corner.
function steer(mob, player, world, others) {
  const get = world.get
  const x = floor(mob.x),
    y = Math.round(mob.y),
    z = floor(mob.z)
  let best = Infinity,
    goal = null
  for (const [dx, dz] of directions) {
    const a = x + dx,
      c = z + dz,
      b = nextFloor(get, a, y, c)
    if (b === null || (b > y && !passable(get(x, y + 2, z)))) continue
    if (dx && dz && (!walkable(get, x + dx, y, z) || !walkable(get, x, y, z + dz) || b !== y)) continue
    const px = a + 0.5,
      pz = c + 0.5
    if (world.lamps.protects(px, b + 0.8, pz)) continue
    if (
      others.some(
        (other) =>
          other !== mob &&
          abs(other.y - b) < 1.6 &&
          (hypot(other.x - px, other.z - pz) < 0.85 || (other.goal?.x === px && other.goal?.z === pz))
      )
    )
      continue
    const score =
      hypot(px - player.x, b - player.y, pz - player.z) + (a === mob.prevX && c === mob.prevZ ? 2 : 0)
    if (score >= best) continue
    best = score
    goal = { x: px, y: b, z: pz }
  }
  mob.prevX = x
  mob.prevZ = z
  mob.goal = goal
  mob.think = 0.35
}

function advance(mob, dt, player, world, others) {
  if (!mob.goal && mob.think <= 0) steer(mob, player, world, others)
  const goal = mob.goal
  if (!goal) return
  const x = floor(goal.x),
    z = floor(goal.z)
  if (!walkable(world.get, x, goal.y, z) || !floorBlock(world.get(x, goal.y - 1, z))) {
    mob.goal = null
    return
  }
  const dx = goal.x - mob.x,
    dz = goal.z - mob.z
  const k = Math.min(1, (1.65 * dt) / Math.max(0.0001, hypot(dx, dz)))
  mob.moving = true
  mob.yaw = Math.atan2(dx, dz)
  mob.x += dx * k
  mob.z += dz * k
  mob.y += (goal.y - mob.y) * k
  if (k === 1) {
    mob.goal = null
    mob.think = 0
  }
}

// Encounters belong to a visit. Reopening at night or respawning always
// grants a fresh grace period. Inventory and the placed lights are saved.
export class Night {
  constructor(record, world) {
    this.record = record
    this.world = world
    this.mobs = []
    this.active = false
    this.cooldown = 0
    this.safe = false
    this.state = record.seed | 0
  }
  random() {
    this.state = (Math.imul(this.state, 1664525) + 1013904223) >>> 0
    return this.state / 4294967296
  }
  spawn(player) {
    const { get, lamps } = this.world
    const { seed, flat } = this.record
    for (let i = 0; i < 12; i++) {
      const angle = player.yaw + (this.first && i === 0 ? 0 : this.random() * Math.PI * 2)
      const r = this.first ? 10 : 11 + 6 * this.random()
      const a = floor(player.x - sin(angle) * r),
        c = floor(player.z - cos(angle) * r)
      const x = a + 0.5,
        z = c + 0.5,
        y = surface(seed, a, c, flat) + 1
      if (abs(y - player.y) > 4 || lamps.protects(x, y + 0.8, z)) continue
      if (![1, 2, 3, 7, 29].includes(get(a, y - 1, c)) || !walkable(get, a, y, c)) continue
      if (this.mobs.some((m) => hypot(m.x - x, m.z - z) < 4)) continue
      let roof = y + 2
      while (roof < 256 && get(a, roof, c) === 0) roof++
      if (roof < 256) continue
      this.mobs.push({
        x,
        y,
        z,
        yaw: angle,
        phase: this.random() * Math.PI * 2,
        hp: 3,
        moving: false,
        hurt: 0,
        attack: 0,
        recover: 0,
        think: 0,
        goal: null
      })
      this.first = false
      return true
    }
    return false
  }
  update(dt, player, vitals, enabled) {
    const active = enabled && this.record.mode === 'survival' && nightTime(this.record.time)
    if (active !== this.active) {
      this.active = active
      this.mobs.length = 0
      this.first = true
      this.wait = 4
      this.safe = false
      this.cooldown = 0
      this.invulnerable = 0
    }
    if (!active) return
    const { get, lamps } = this.world
    this.safe = lamps.protects(player.x, player.y + 0.8, player.z)
    this.cooldown = Math.max(0, this.cooldown - dt)
    this.invulnerable -= dt
    this.wait -= dt
    if (this.wait <= 0 && !this.safe && this.mobs.length < MAX_MOBS) {
      this.wait = this.spawn(player) ? 18 + 5 * this.random() : 3
    }
    for (let i = this.mobs.length - 1; i >= 0; i--) {
      const m = this.mobs[i]
      const dx = player.x - m.x,
        dz = player.z - m.z
      if (
        hypot(dx, dz) > 28 ||
        abs(m.y - player.y) > 8 ||
        lamps.protects(m.x, m.y + 0.8, m.z) ||
        !walkable(get, floor(m.x), Math.round(m.y), floor(m.z))
      ) {
        this.mobs.splice(i, 1)
        continue
      }
      m.hurt = Math.max(0, m.hurt - dt)
      m.recover -= dt
      m.think -= dt
      m.moving = false
      const close = !this.safe && inReach(get, player, m)
      if (m.attack > 0) {
        if (m.attack > 0.12 && m.attack - dt <= 0.12 && close && this.invulnerable <= 0) {
          vitals.damage(2, 'A Duskling caught you.')
          this.invulnerable = 1.2
        }
        m.attack = Math.max(0, m.attack - dt)
      } else if (close && (!m.goal || m.goal.y === m.y)) {
        m.yaw = Math.atan2(dx, dz)
        if (m.recover <= 0) {
          m.attack = 0.36
          m.recover = 2
        }
      } else if (!m.hurt) {
        advance(m, dt, player, this.world, this.mobs)
      }
    }
  }

  // Generous vertical aim helps touch users at close range. Only a
  // visible target in front of the crosshair can interrupt mining.
  target(player) {
    if (!this.mobs.length) return null
    const s = sin(player.yaw),
      c = cos(player.yaw)
    let target = null,
      nearest = 3.5
    for (const m of this.mobs) {
      const dx = m.x - player.x,
        dz = m.z - player.z
      const depth = -s * dx - c * dz
      if (depth < 0 || depth > nearest || abs(c * dx - s * dz) > 0.54) continue
      const height = player.eyeY + Math.tan(player.pitch) * depth - m.y
      if (height < -0.05 || height > 1.65 || hypot(dx, dz, player.eyeY - m.y - 0.9) > 3.5) continue
      if (!visible(this.world.get, player.x, player.eyeY, player.z, m.x, m.y + 0.9, m.z)) continue
      target = m
      nearest = depth
    }
    return target
  }
  strike(mob) {
    const index = this.mobs.indexOf(mob)
    if (this.cooldown > 0 || index < 0) return null
    this.cooldown = 0.38
    mob.attack = 0
    mob.recover = 1
    mob.hurt = 0.22
    mob.hp--
    if (mob.hp) return 'hit'
    this.mobs.splice(index, 1)
    const full = add(this.record.pack, 43, 1)
    syncBelt(this.record)
    return full ? 'full' : 'glowstone'
  }
}
