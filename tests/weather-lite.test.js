import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LiteView } from '../src/lite-view.js'
import { LiteWorld } from '../src/lite-world.js'

// Use the full software pipeline with a blank white atlas and an empty chunk.
function scene() {
  const view = Object.create(LiteView.prototype)
  const width = 101,
    height = 79
  view.image = { width, height, data: new Uint8ClampedArray(width * height * 4) }
  view.focal = 80
  view.ctx = { putImageData() {} }
  view.texture = new Uint8ClampedArray(256 * 256 * 4).fill(255)
  const cells = new Uint8Array(65536)
  view.world = new LiteWorld({ seed: 1, flat: true, edits: {} })
  view.world.x = view.world.z = 0
  view.world.grid[12] = cells
  const player = { x: 8.5, eyeY: 1, z: 10.5, yaw: 0, pitch: 0 }
  const weather = { rain: 1, snow: 0, count: 1, particles: new Float32Array([8.5, 1, 6.5, 0.3, 0.5]) }
  function draw(count = 0, mobs = [], loot = [], time = 0.25) {
    weather.count = count
    const light = view.draw(player, null, time, 0, 2, true, mobs, loot, count < 0 ? null : weather)
    assert.equal(light, time === 0.25 ? 1 : 0)
    return view.image.data.slice()
  }
  return { view, player, weather, draw, cells }
}

function changedPixels(a, b) {
  let count = 0
  for (let i = 0; i < a.length; i += 4) {
    if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) count++
    assert.equal(a[i + 3], 255)
  }
  return count
}

test('overcast skies preserve daylight and skip particles underwater and in clear weather', () => {
  const { draw, view, weather, player } = scene()
  const clear = draw(-1)
  const rain = draw()
  assert.notDeepEqual(clear, rain)
  weather.snow = 1
  weather.rain = 0
  const snow = draw()
  assert.notDeepEqual(snow, clear)
  assert.notDeepEqual(snow, rain)
  assert.notDeepEqual(draw(0, [], [], 0.75), snow)
  player.underwater = true
  assert.deepEqual(draw(1), draw(-1))
  player.underwater = false
  weather.snow = 0
  assert.deepEqual(draw(1), clear)
  assert.equal(view.depth, undefined)
})

test('rain streaks, spray and square flakes project at world scale and reuse the depth buffer', () => {
  const { draw, view, weather, player } = scene()
  const rain = draw(1)
  const buffer = view.depth
  assert.equal(changedPixels(rain, draw()), 6)
  assert.ok(buffer.every((d) => d === 0))
  weather.particles[3] = 0.1
  weather.particles[4] = -0.5
  assert.equal(changedPixels(draw(1), draw()), 1)
  weather.rain = 0
  weather.snow = 1
  weather.particles[4] = 0.8
  const flakes = draw(1)
  assert.equal(changedPixels(flakes, draw()), 4)
  player.yaw = Math.PI / 2
  assert.deepEqual(draw(1), draw())
  weather.particles[0] = 4.5
  weather.particles[2] = 10.5
  assert.equal(changedPixels(draw(1), draw()), 4)
  player.pitch = -Math.PI / 2
  assert.deepEqual(draw(1), draw())
  assert.equal(view.depth, buffer)
})

test('rain blends in front of walls but stays behind opaque terrain, creatures and loot', () => {
  const { draw, view, weather, player, cells } = scene()
  cells[8 * 16 + 8] = cells[256 + 8 * 16 + 8] = 3
  const wall = draw()
  assert.deepEqual(draw(1), wall)
  const wallDepth = view.depth.slice()
  weather.particles[2] = 9.5
  assert.notDeepEqual(draw(1), wall)
  assert.deepEqual(view.depth, wallDepth)
  cells.fill(0)
  weather.particles[2] = 6.5
  const mobs = [{ x: 8.5, y: 0, z: 8.5, yaw: 0, phase: 0, hurt: 0, attack: 0, moving: false }]
  assert.deepEqual(draw(1, mobs), draw(0, mobs))
  assert.equal(view.depth, view.dusk.depth)
  player.eyeY = 0.36
  weather.particles[1] = 0.36
  const loot = [{ x: 8.5, y: 0, z: 8.5, id: 65, count: 1 }]
  assert.deepEqual(draw(1, [], loot), draw(0, [], loot))
})
