import { isPlant } from './blocks.js'
// Coordinates are the center of the player's feet. +Y is up, and the camera
// looks along -Z at yaw = pitch = 0 (Three.js YXZ Euler order).
const RADIUS = 0.3,
  HEIGHT = 1.8,
  EPS = 1e-7
const REACH = 6
const solid = (id) => id !== 0 && id !== 6 && !isPlant(id)

// AABB with open faces. The epsilon keeps a face resting exactly on a
// neighboring block from snagging on it during tangential motion.
function collision(get, x, y, z, height = HEIGHT) {
  const x1 = Math.floor(x + RADIUS - EPS)
  const y1 = Math.floor(y + height - EPS)
  const z1 = Math.floor(z + RADIUS - EPS)
  for (let j = Math.floor(y + EPS); j <= y1; j++)
    for (let k = Math.floor(z - RADIUS + EPS); k <= z1; k++)
      for (let i = Math.floor(x - RADIUS + EPS); i <= x1; i++) {
        const id = get(i, j, k)
        if (solid(id)) return id // Includes unloaded chunks (-1).
      }
  return 0
}

function support(get, x, y, z) {
  return collision(get, x, y - 0.04, z, 0.04)
}

export class Player {
  constructor({ x = 0.5, y = 80, z = 0.5, yaw = 0, pitch = 0, flying = false } = {}) {
    Object.assign(this, { x, y, z, yaw, pitch, flying })
    this.vx = this.vy = this.vz = 0
    this.grounded = this.underwater = this.wet = false
    this.crouch = this.stride = 0
  }

  get eyeY() {
    return this.y + 1.62 - this.crouch * 0.18
  }

  snapshot() {
    const { x, y, z, yaw, pitch, flying } = this
    return { x, y, z, yaw, pitch, flying }
  }

  look(dx, dy) {
    this.yaw = (this.yaw - dx) % (2 * Math.PI)
    this.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, this.pitch - dy))
  }

  toggleFlight() {
    this.flying = !this.flying
    this.vy = 0
    this.grounded = false
  }

  overlaps(x, y, z) {
    return (
      this.x + RADIUS > x + EPS &&
      this.x - RADIUS < x + 1 - EPS &&
      this.y + HEIGHT > y + EPS &&
      this.y < y + 1 - EPS &&
      this.z + RADIUS > z + EPS &&
      this.z - RADIUS < z + 1 - EPS
    )
  }

  tick(dt, input, get, sound = () => {}) {
    if (!(dt > 0)) return
    if (get(Math.floor(this.x), Math.floor(this.y), Math.floor(this.z)) === -1) return
    const { forward = 0, right = 0, jump, down, sprint } = input
    const sin = Math.sin(this.yaw),
      cos = Math.cos(this.yaw)
    const divisor = Math.max(1, Math.hypot(forward, right))
    const dx = (right * cos - forward * sin) / divisor
    const dz = (-forward * cos - right * sin) / divisor
    // Keep even the fastest fall under one voxel per collision pass.
    dt = Math.min(dt, 0.1)
    const steps = Math.ceil(dt * 90)
    const h = dt / steps
    for (let i = 0; i < steps; i++) {
      const wet = get(Math.floor(this.x), Math.floor(this.y + 0.1), Math.floor(this.z)) === 6
      if (wet && !this.wet && this.vy < -5) sound('splash', 6)
      this.wet = wet
      const swimming = wet && !this.flying
      const sneak = down && !this.flying && !swimming
      this.crouch += ((sneak ? 1 : 0) - this.crouch) * (1 - Math.exp(-22 * h))
      const speed = this.flying ? (sprint ? 17 : 9) : swimming ? 3 : sneak ? 1.5 : sprint ? 6.2 : 4.4
      const gain = 1 - Math.exp(-h * (this.flying ? 11 : this.grounded ? 24 : 9))
      this.vx += (dx * speed - this.vx) * gain
      this.vz += (dz * speed - this.vz) * gain
      const floor = support(get, this.x, this.y, this.z)
      if (this.flying || swimming) {
        const rise = jump ? 1 : down ? -1 : 0
        const target = this.flying ? rise * 7 : rise ? rise * 4.6 : -1.6
        this.vy += (target - this.vy) * (1 - Math.exp(-h * 14))
      } else {
        if (jump && floor && this.vy <= 0) {
          this.vy = 8.3
          sound('jump', floor)
        }
        this.vy = Math.max(-48, this.vy - 26.4 * h)
      }
      const prevX = this.x,
        prevZ = this.z
      const guard = sneak && floor && this.vy <= 0
      const x = this.x + this.vx * h
      let blocked = false
      if (guard && !support(get, x, this.y, this.z)) this.vx = 0
      else if (collision(get, x, this.y, this.z)) {
        blocked = true
        this.x = this.vx > 0 ? Math.floor(x + RADIUS) - RADIUS : Math.ceil(x - RADIUS) + RADIUS
        this.vx = 0
      } else this.x = x

      const z = this.z + this.vz * h
      if (guard && !support(get, this.x, this.y, z)) this.vz = 0
      else if (collision(get, this.x, this.y, z)) {
        blocked = true
        this.z = this.vz > 0 ? Math.floor(z + RADIUS) - RADIUS : Math.ceil(z - RADIUS) + RADIUS
        this.vz = 0
      } else this.z = z

      // Push off at the waterline to let a swimmer jump onto a one-block bank.
      if (
        swimming &&
        blocked &&
        jump &&
        get(Math.floor(this.x), Math.floor(this.y + 0.3), Math.floor(this.z)) === 0
      ) {
        this.vy = 8.6
      }
      const y = this.y + this.vy * h
      const hit = collision(get, this.x, y, this.z)
      this.grounded = !this.flying && this.vy <= 0 && !!hit
      if (hit) {
        this.y = this.vy > 0 ? Math.floor(y + HEIGHT) - HEIGHT : Math.ceil(y)
        this.vy = 0
      } else this.y = Math.max(0, Math.min(300, y))

      if (this.grounded && !swimming && !sneak) {
        this.stride += Math.hypot(this.x - prevX, this.z - prevZ)
        if (this.stride > 1.85) {
          sound('step', hit)
          this.stride -= 1.85
        }
      }
    }
    this.underwater = get(Math.floor(this.x), Math.floor(this.eyeY), Math.floor(this.z)) === 6
  }

  // Exact grid traversal. Infinite crossing distances skip axes parallel to
  // the ray. A negative coordinate still belongs to the cell below it.
  pick(get, includeWater = false) {
    const origin = [this.x, this.eyeY, this.z]
    const cos = Math.cos(this.pitch)
    const d = [-Math.sin(this.yaw) * cos, Math.sin(this.pitch), -Math.cos(this.yaw) * cos]
    const cell = origin.map(Math.floor)
    const step = d.map((v) => (v < 0 ? -1 : 1))
    const delta = d.map((v) => (Math.abs(v) < 1e-12 ? Infinity : 1 / Math.abs(v)))
    const next = d.map((v, i) =>
      delta[i] === Infinity ? Infinity : (cell[i] + (v > 0 ? 1 : 0) - origin[i]) / v
    )
    while (true) {
      const axis = next[0] < next[1] ? (next[0] < next[2] ? 0 : 2) : next[1] < next[2] ? 1 : 2
      if (next[axis] > REACH) return null
      cell[axis] += step[axis]
      next[axis] += delta[axis]
      const [x, y, z] = cell
      const id = get(x, y, z)
      if (id < 0) return null
      if (id && (includeWater || id !== 6)) {
        return {
          x,
          y,
          z,
          id,
          nx: axis === 0 ? -step[0] : 0,
          ny: axis === 1 ? -step[1] : 0,
          nz: axis === 2 ? -step[2] : 0
        }
      }
    }
  }
}
