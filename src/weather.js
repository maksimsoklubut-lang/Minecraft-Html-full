// A weather interval has one shower, with different onset and duration
// for each world seed and interval. The timer only runs in Auto mode.
const interval = 210
export const weatherPeriod = interval * 256
export const weatherModes = ['auto', 'clear', 'rain', 'snow']
const snowLine = 86
const empty = new Float64Array(0)
const clamp = (x) => Math.min(1, Math.max(0, x))

function mix(value) {
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d)
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b)
  return (value ^ (value >>> 16)) >>> 0
}

function windowAt(seed, index) {
  const hash = mix(seed ^ Math.imul(index + 1, 0x9e3779b1))
  const start = 70 + (hash % 41)
  return { start, end: start + 65 + ((hash >>> 12) % 26) }
}

function precipitation(mode, y) {
  return mode === 'auto' ? (y >= snowLine ? 'snow' : 'rain') : mode
}

// Show the next transition from the same clock that drives the sky.
export function forecast(record, y) {
  const { mode, time } = record.weather
  if (mode !== 'auto') return { kind: mode }
  const index = Math.floor(time / interval)
  const { start, end } = windowAt(record.seed, index)
  const t = time % interval
  const wet = precipitation(mode, y)
  if (t >= start && t < end) return { kind: wet, next: 'clear', seconds: Math.ceil(end - t) }
  const next = t < start ? start : interval + windowAt(record.seed, (index + 1) % 256).start
  return { kind: 'clear', next: wet, seconds: Math.ceil(next - t) }
}

export class Weather {
  constructor(record, world, lite = false) {
    this.state = record.weather ??= { mode: 'auto', time: 0 }
    this.seed = record.seed
    this.world = world
    this.radius = lite ? 8 : 11
    this.layers = lite ? 4 : 6
    this.particles = empty
    this.clock = this.state.time
    this.count = this.rain = this.snow = this.volume = 0
    this.advance(0)
  }

  advance(seconds) {
    const state = this.state
    this.clock += seconds
    if (state.mode !== 'auto') {
      this.intensity = state.mode === 'clear' ? 0 : 1
      return
    }
    state.time = (state.time + seconds) % weatherPeriod
    const index = Math.floor(state.time / interval)
    if (index !== this.index) {
      this.index = index
      this.window = windowAt(this.seed, index)
    }
    const t = state.time % interval
    const f = clamp(Math.min(t - this.window.start, this.window.end - t) / 7)
    this.intensity = f * f * (3 - 2 * f)
  }

  // Local to the crop, not to the camera. A player high in the snow
  // can still have a rainy garden down by the lake.
  get canWater() {
    return this.intensity >= 0.25 && this.state.mode !== 'snow'
  }

  waters(x, y, z) {
    return this.canWater && precipitation(this.state.mode, y) === 'rain' && this.world.roof(x, z) <= y
  }

  update(player, showParticles = true) {
    const snow = precipitation(this.state.mode, player.y) === 'snow'
    this.rain = snow ? 0 : this.intensity
    this.snow = snow ? this.intensity : 0
    this.count = this.volume = 0
    if (!this.intensity || player.underwater) return
    const px = Math.floor(player.x),
      pz = Math.floor(player.z)
    if (this.rain) {
      const cover = this.world.roof(px, pz) - player.eyeY
      this.volume = this.rain * (cover <= 0 ? 1 : cover < 6 ? 0.34 : cover < 12 ? 0.12 : 0)
    }
    if (!showParticles) return
    const radius = this.radius
    if (!this.particles.length)
      this.particles = new Float64Array((radius * 2 + 1) ** 2 * this.layers * 5)
    const out = this.particles
    const clock = this.clock
    const low = Math.floor(player.eyeY) - 7
    const layers = snow ? this.layers - 1 : this.layers
    let index = 0
    // Use fixed columns in the world. A turn doesn't drag the rain with
    // the camera. Each column gets one shelter lookup for all layers.
    for (let x = px - radius; x <= px + radius; x++) {
      const dx = x + 0.5 - player.x
      for (let z = pz - radius; z <= pz + radius; z++) {
        const dz = z + 0.5 - player.z
        const d2 = dx * dx + dz * dz
        if (d2 >= radius * radius) continue
        const roof = this.world.roof(x, z)
        if (roof >= low + 16) continue
        const fade = this.intensity * Math.min(1, (1 - d2 / (radius * radius)) * 2)
        let hash = mix(this.seed ^ Math.imul(x, 73856093) ^ Math.imul(z, 19349663))
        for (let i = 0; i < layers; i++) {
          hash = mix(hash + 0x9e3779b1)
          const speed = (snow ? 1.15 : 12) * (1 + (hash & 255) / 512)
          const phase = (hash >>> 16) / 4096 - clock * speed - low
          let y = low + phase - 16 * Math.floor(phase / 16)
          const fall = y - roof
          if (fall < (snow ? 0 : -1.65)) continue
          // Change the sub-block position each time a particle wraps.
          const step = mix(hash ^ Math.floor(phase / 16))
          const u = (step & 1023) / 1024,
            v = ((step >>> 10) & 1023) / 1024
          let fx = x + 0.05 + 0.9 * u,
            fz = z + 0.05 + 0.9 * v
          const size = ((hash >>> 8) & 255) / 256
          let height, alpha
          if (snow) {
            fx = x + 0.25 + 0.5 * u + 0.22 * Math.sin(clock * 1.7 + size * 10)
            fz = z + 0.25 + 0.5 * v + 0.22 * Math.cos(clock * 1.25 + u * 10)
            height = 0.075 + 0.065 * size
            alpha = 0.62 + 0.33 * v
          } else if (fall < 0) {
            // A short upward arc and fade at the surface, even on water.
            const age = -fall / 1.65
            height = 0.065 + 0.05 * size
            y = roof + 0.06 + 0.55 * age * (1 - age)
            alpha = -0.64 * (1 - age)
          } else {
            height = 0.23 + 0.14 * size
            alpha = 0.26 + 0.29 * v
          }
          if (y - height * 0.5 < roof) continue
          const rx = fx - player.x,
            rz = fz - player.z,
            ry = y - player.eyeY
          const visibility =
            fade * clamp((rx * rx + ry * ry + rz * rz - 0.55) * 0.65) * clamp((7 - Math.abs(ry)) * 0.65)
          if (visibility <= 0.01) continue
          out[index++] = fx
          out[index++] = y
          out[index++] = fz
          out[index++] = height
          out[index++] = alpha * visibility
        }
      }
    }
    this.count = index / 5
  }
}
