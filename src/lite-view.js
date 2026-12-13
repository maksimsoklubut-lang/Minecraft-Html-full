import { atlas, blocks, isPlant } from './blocks.js'
import { LiteWorld } from './lite-world.js'
import { LIGHT_RADIUS } from './lamps.js'
import { DuskLite } from './dusk-lite.js'
import { LootLite } from './loot-lite.js'
import { drawWeather } from './weather-lite.js'

// Compatibility renderer for mobile file viewers with no WebGL. Each ray
// steps between voxel faces. Keep the hot loop allocation-free, sampling
// the same 16x16 textures and the same block IDs as the WebGL renderer.
const top = blocks.map((b) => b.top),
  side = blocks.map((b) => b.side),
  bottom = blocks.map((b) => b.bottom)
const clamp = (x) => Math.max(0, Math.min(1, x))
const floor = Math.floor
const empty = []
export class LiteView {
  constructor(canvas) {
    this.lite = true
    // A canvas that already tried WebGL can refuse a 2D context. Render
    // over the input surface without replacing its touch listeners.
    this.canvas = document.createElement('canvas')
    this.canvas.id = 'pixels'
    canvas.after(this.canvas)
    this.ctx = this.canvas.getContext('2d', { alpha: false })
    if (!this.ctx) throw Error('Canvas 2D is unavailable in this viewer.')
    const source = document.createElement('canvas')
    source.width = source.height = 256
    const ctx = source.getContext('2d')
    ctx.drawImage(atlas, 0, 0)
    this.texture = ctx.getImageData(0, 0, 256, 256).data
  }
  load(record, onError) {
    this.world?.dispose()
    return (this.world = new LiteWorld(record, onError))
  }
  resize(scale, fov) {
    const aspect = innerWidth / innerHeight
    const h = Math.round(Math.sqrt(65000 / aspect) * scale)
    const w = Math.round(h * aspect)
    this.focal = h / (2 * Math.tan((fov * Math.PI) / 360))
    if (w === this.canvas.width && h === this.canvas.height && this.image) return
    this.canvas.width = w
    this.canvas.height = h
    this.image = this.ctx.createImageData(w, h)
  }
  draw(player, hit, time, clock, radius, clouds, mobs = empty, loot = empty, weather = null) {
    const { width: w, height: h, data } = this.image
    const { grid, x: cx, z: cz } = this.world,
      tex = this.texture
    const ox = player.x,
      oy = player.eyeY,
      oz = player.z
    const a = Math.sin(player.yaw),
      b = Math.cos(player.yaw)
    const p = Math.sin(player.pitch),
      q = Math.cos(player.pitch)
    const light = clamp(0.55 + Math.sin(time * 2 * Math.PI) * 2)
    const underwater = player.underwater
    const rain = underwater ? 0 : (weather?.rain ?? 0)
    const snow = underwater ? 0 : (weather?.snow ?? 0)
    const cover = rain + snow
    const falling = cover > 0 && weather.count > 0
    // Cooler light in rain and a pale, shorter horizon in snow. Keep the
    // daylight clock independent of weather and leave lamps emissive.
    const range = underwater ? 12 : 32 - rain * 9.6 - snow * 14.4
    const ambient = 0.4 + 0.6 * light - rain * (0.025 + 0.16 * light) + snow * (0.05 - 0.12 * light)
    const fogR = underwater ? 34 : 39 + 155 * light - rain * (8 + 35 * light) + snow * 17
    const fogG = underwater ? 87 : 52 + 178 * light - rain * (8 + 43 * light) + snow * (20 - 24 * light)
    const fogB = underwater
      ? 154
      : 92 + 163 * light - rain * (18 + 35 * light) + snow * (17 - 32 * light)
    const skyR = (24 + 99 * light) * (1 - 0.54 * rain - 0.69 * snow)
    const skyG = (34 + 43 * light) * (1 - 0.36 * rain - 0.59 * snow)
    const skyB = 17 + rain * (18 + 8 * light) + snow * 5
    const frame = 224 + (floor(clock * 10) % 32)
    if (mobs.length) {
      this.dusk ??= new DuskLite()
      this.dusk.depth = this.depth
    }
    if (loot.length) this.loot ??= new LootLite(tex)
    const mobDepth = mobs.length && this.dusk.prepare(mobs, player, this.image, this.focal, range)
    const lootVisible =
      loot.length && this.loot.prepare(loot, player, this.image, this.focal, range, clock)
    // Skip inverse-depth stores entirely on clear frames with no
    // visible mobs or drops. Weather reuses the same depth buffer.
    if (mobDepth) this.depth = mobDepth
    else if ((lootVisible || falling) && this.depth?.length !== w * h)
      this.depth = new Float32Array(w * h)
    const depth = (mobDepth || lootVisible || falling) && this.depth
    const ceiling = this.world.ceiling ?? 255
    const offset = 12 - cx - 5 * cz
    const lights = this.world.lamps.nearest(ox, oy, oz)
    const radius2 = LIGHT_RADIUS * LIGHT_RADIUS
    let out = 0
    for (let row = 0; row < h; row++) {
      const v = (h * 0.5 - row - 0.5) / this.focal
      const forward = q - p * v,
        ry = p + q * v
      for (let col = 0; col < w; col++) {
        const u = (col + 0.5 - w * 0.5) / this.focal
        const rx = b * u - a * forward,
          rz = -a * u - b * forward
        const inv = 1 / Math.sqrt(1 + u * u + v * v)
        const dx = rx * inv,
          dy = ry * inv,
          dz = rz * inv
        const sx = dx < 0 ? -1 : 1,
          sy = dy < 0 ? -1 : 1,
          sz = dz < 0 ? -1 : 1
        const ix = 1 / (Math.abs(dx) || 1e-10),
          iy = 1 / (Math.abs(dy) || 1e-10),
          iz = 1 / (Math.abs(dz) || 1e-10)
        let x = floor(ox),
          y = floor(oy),
          z = floor(oz)
        let tx = (dx < 0 ? ox - x : x + 1 - ox) * ix
        let ty = (dy < 0 ? oy - y : y + 1 - oy) * iy
        let tz = (dz < 0 ? oz - z : z + 1 - oz) * iz
        let t = 0,
          axis = 0,
          painted = false
        while (t < range) {
          if (tx < ty && tx < tz) {
            t = tx
            tx += ix
            x += sx
            axis = 0
          } else if (ty < tz) {
            t = ty
            ty += iy
            y += sy
            axis = 1
          } else {
            t = tz
            tz += iz
            z += sz
            axis = 2
          }
          if (t >= range || y < 0 || (y > ceiling && sy > 0)) break
          const cells = grid[offset + (x >> 4) + 5 * (z >> 4)]
          if (!cells) break
          const id = cells[(y << 8) + ((z & 15) << 4) + (x & 15)]
          if (!id || (id === 6 && underwater)) continue
          const plant = isPlant(id)
          let tu, tv
          if (plant) {
            // A vertical, camera-facing slice through the center of the plant.
            const horiz = dx * dx + dz * dz
            if (horiz < 0.001) continue
            const dist = ((x + 0.5 - ox) * dx + (z + 0.5 - oz) * dz) / horiz
            if (dist < t || dist > Math.min(tx, ty, tz)) continue
            tu = 0.5 + ((oz - z - 0.5) * dx - (ox - x - 0.5) * dz) / Math.sqrt(horiz)
            tv = y + 1 - (oy + dy * dist)
            if (tu < 0 || tu >= 1 || tv < 0 || tv >= 1) continue
            t = dist
          } else {
            tu = axis === 0 ? oz + dz * t : ox + dx * t
            tv = axis === 1 ? oz + dz * t : -(oy + dy * t)
            tu -= floor(tu)
            tv -= floor(tv)
          }
          const tile = id === 6 ? frame : axis === 1 ? (sy === 1 ? bottom[id] : top[id]) : side[id]
          const index =
            4 * ((tile & 15) * 16 + floor(tu * 16) + ((tile >> 4) * 16 + floor(tv * 16)) * 256)
          if (tex[index + 3] < 110) continue
          let shade = plant
            ? 1
            : axis === 1
              ? sy < 0
                ? 1
                : 0.6
              : axis === 0
                ? sx > 0
                  ? 0.94
                  : 0.78
                : 0.88
          if (hit && x === hit.x && y === hit.y && z === hit.z) {
            shade *= Math.min(tu, tv, 1 - tu, 1 - tv) < 0.019 ? 0.28 : 1.13
          }
          let glow = 0
          if (lights.length) {
            const px = ox + dx * t,
              py = oy + dy * t,
              pz = oz + dz * t
            let nearest = radius2
            for (let i = 0; i < lights.length; i++) {
              const lamp = lights[i]
              const lx = px - lamp.x,
                ly = py - lamp.y,
                lz = pz - lamp.z
              nearest = Math.min(nearest, lx * lx + ly * ly + lz * lz)
            }
            // These colors are already in display space, so use the square
            // root of the strength and tint from the linear WebGL shader.
            glow = (1 - nearest / radius2) * (0.54 + 0.46 * shade)
          }
          if (id !== 32 && id !== 43 && id !== 85) shade *= ambient
          const fog = clamp((t / range - 0.48) / 0.52)
          shade *= 1 - fog
          glow *= 1 - fog
          data[out++] = tex[index] * Math.max(shade, 1.22 * glow) + fogR * fog
          data[out++] = tex[index + 1] * Math.max(shade, 0.94 * glow) + fogG * fog
          data[out++] = tex[index + 2] * Math.max(shade, 0.62 * glow) + fogB * fog
          painted = true
          break
        }
        if (!painted) {
          let blue = underwater ? 0 : clamp(dy * 1.7)
          if (clouds && dy > 0.1) {
            if (((floor((dx * 3) / dy + clock * 0.05) * 17 + floor((dz * 4) / dy) * 23) & 7) < 2)
              blue = -0.35 + cover * (blue + 0.65)
            // A second, slower bank softens the regular cloud pattern.
            if (cover && ((floor((dx * 5) / dy + clock * 0.03) * 13 + floor((dz * 3) / dy) * 5) & 7) < 4)
              blue -= cover * 0.22
          }
          data[out++] = fogR - blue * skyR
          data[out++] = fogG - blue * skyG
          data[out++] = fogB - blue * skyB
        }
        // The DDA measures distance along a unit ray. Its projection onto the
        // camera's forward axis is t * inv. Sky has zero inverse depth.
        if (depth) depth[out >> 2] = painted ? 1 / (t * inv) : 0
        data[out++] = 255
      }
    }
    if (mobDepth) this.dusk.draw(clock, fogR, fogG, fogB)
    if (lootVisible) this.loot.draw(depth, fogR, fogG, fogB)
    if (falling) drawWeather(weather, player, this.image, this.focal, depth, light)
    this.ctx.putImageData(this.image, 0, 0)
    return light
  }
}
