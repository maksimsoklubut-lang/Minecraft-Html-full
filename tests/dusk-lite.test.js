import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LiteView } from '../src/lite-view.js'
import { LiteWorld } from '../src/lite-world.js'

const mob = { x: 8.5, y: 0, z: 7.5, yaw: 0, phase: 0, hurt: 0, attack: 0, moving: false }

// Use the real raycaster and a blank atlas in place of the browser canvas.
function scene() {
  const view = Object.create(LiteView.prototype)
  const width = 101,
    height = 79
  view.image = { width, height, data: new Uint8ClampedArray(width * height * 4) }
  view.focal = 58
  view.ctx = { putImageData() {} }
  view.texture = new Uint8ClampedArray(256 * 256 * 4).fill(255)
  const cells = new Uint8Array(65536)
  view.world = new LiteWorld({ seed: 1, flat: true, edits: {} })
  view.world.x = view.world.z = 0
  view.world.grid[12] = cells
  const player = { x: 8.5, eyeY: 1.04, z: 10.5, yaw: 0, pitch: 0 }
  function draw(...mobs) {
    view.draw(player, null, 0.75, 2, 2, false, mobs)
    return view.image.data.slice()
  }
  return { view, player, draw, cells }
}

test('software creatures disappear behind walls and reappear when the wall is mined', () => {
  const { draw, cells, view } = scene()
  const sky = draw()
  const clear = draw(mob)
  assert.ok(clear.some((v, i) => v !== sky[i]))
  const buffer = view.dusk.depth
  const wall = 8 * 16 + 8
  cells[wall] = 3
  const half = draw(mob)
  assert.ok(half.some((v, i) => v !== clear[i]))
  const lowWall = draw()
  assert.ok(half.some((v, i) => v !== lowWall[i]))
  cells[wall + 256] = 3
  assert.deepEqual(draw(mob), draw())
  cells.fill(0)
  assert.deepEqual(draw(mob), clear)
  assert.equal(view.dusk.depth, buffer)
})

test('camera and creature rotations agree, overlapping mobs respect depth regardless of order', () => {
  const { draw, player } = scene()
  const a = draw(mob)
  const far = { ...mob, z: 5, hurt: 0.2 }
  assert.deepEqual(draw(mob, far), draw(far, mob))
  player.yaw = Math.PI / 2
  assert.deepEqual(draw({ ...mob, x: 5.5, z: 10.5, yaw: Math.PI / 2 }), a)
})

test('off-screen mobs skip depth allocation and near-plane clipping produces finite depths', () => {
  const { view, draw, player } = scene()
  const sky = draw()
  assert.deepEqual(draw({ ...mob, z: 15 }, { ...mob, x: 18 }, { ...mob, z: -40 }), sky)
  assert.equal(view.dusk.depth, undefined)
  player.pitch = -0.3
  const tiltedSky = draw()
  const close = draw({ ...mob, x: 8.95, z: 10.25 })
  assert.ok(view.dusk.depth.some((d) => d > 0))
  assert.ok(view.dusk.depth.every((d) => Number.isFinite(d) && d >= 0 && d < 29))
  assert.ok(close.some((v, i) => v !== tiltedSky[i]))
})

test('a nearby light warms the software terrain and removing it restores the original colors', () => {
  const { view, draw, cells } = scene()
  const wall = 8 * 16 + 8
  cells[wall] = cells[wall + 256] = 3
  const before = draw()
  const chunk = { cx: 0, cz: 0, key: '0,0' }
  view.world.lamps.edit(chunk, 9 * 16 + 9 + 256, 43)
  const lit = draw()
  const i = 4 * (39 * 101 + 50)
  assert.ok(lit[i] > before[i])
  assert.ok(lit[i] > lit[i + 2])
  view.world.lamps.edit(chunk, 9 * 16 + 9 + 256, 0)
  assert.deepEqual(draw(), before)
})
