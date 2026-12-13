import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blocks } from '../src/blocks.js'
import { LiteView } from '../src/lite-view.js'
import { LiteWorld } from '../src/lite-world.js'

const apple = { x: 8.5, y: 0, z: 8.5, id: 65, count: 1 }
const bag = { x: 8.5, y: 0, z: 8.5, items: [{ id: 65, count: 1, wear: 0 }] }

// Use the real raycaster with a small synthetic atlas. The apple tile is
// transparent on its left half so we can check exact cutout occlusion.
function scene() {
  const view = Object.create(LiteView.prototype)
  const width = 121,
    height = 91
  view.image = { width, height, data: new Uint8ClampedArray(width * height * 4) }
  view.focal = 80
  view.ctx = { putImageData() {} }
  view.texture = new Uint8ClampedArray(256 * 256 * 4)
  function tile(id, color, start = 0) {
    for (let y = 0; y < 16; y++)
      for (let x = start; x < 16; x++)
        view.texture.set(color, 4 * ((id & 15) * 16 + x + 256 * ((id >> 4) * 16 + y)))
  }
  tile(3, [100, 100, 100, 255])
  tile(blocks[63].top, [160, 110, 60, 255])
  tile(blocks[63].side, [140, 70, 30, 255])
  tile(blocks[65].side, [255, 0, 0, 255], 8)
  tile(blocks[66].side, [0, 255, 0, 255])
  const cells = new Uint8Array(65536)
  view.world = new LiteWorld({ seed: 1, flat: true, edits: {} })
  view.world.x = view.world.z = 0
  view.world.grid[12] = cells
  const player = { x: 8.5, eyeY: 0.45, z: 11.5, yaw: 0, pitch: 0 }
  function draw(loot = [], mobs = [], time = 1) {
    view.draw(player, null, 0.75, time, 2, false, mobs, loot)
    return view.image.data.slice()
  }
  return { view, cells, draw, player }
}

test('loot silhouettes bob, respect walls and reuse cached graphics', () => {
  const { view, draw, cells } = scene()
  const sky = draw()
  const shown = draw([apple])
  assert.notDeepEqual(shown, sky)
  const graphic = view.loot.sprites[65]
  assert.notDeepEqual(draw([apple], [], 0.25), shown)
  assert.equal(view.loot.sprites[65], graphic)
  cells[10 * 16 + 8] = cells[256 + 10 * 16 + 8] = 3
  const wall = draw()
  assert.deepEqual(draw([bag, apple]), wall)
  cells.fill(0)
  assert.deepEqual(draw([apple]), shown)
})

test('transparent sprite pixels reveal more distant drops in either draw order', () => {
  const { draw, view } = scene()
  const far = { ...apple, id: 66, z: 7.5 }
  const image = draw([apple, far])
  assert.deepEqual(image, draw([far, apple]))
  const pixel = (x) => [
    ...image.slice(4 * (46 * view.image.width + x), 4 * (46 * view.image.width + x) + 3)
  ]
  assert.deepEqual(pixel(58), [0, 255, 0])
  assert.deepEqual(pixel(62), [255, 0, 0])
})

test('a lost backpack has a gold marker and shares depth with moving creatures', () => {
  const { view, draw } = scene()
  const image = draw([bag])
  const depth = view.depth
  const gold = image.findIndex(
    (v, i) => i % 4 === 0 && v === 255 && image[i + 1] === 189 && image[i + 2] === 32
  )
  assert.ok(gold >= 0 && gold < 4 * view.image.width * 40)
  const mobs = [{ x: 8.5, y: 0, z: 10, yaw: 0, phase: 0, hurt: 0, attack: 0, moving: false }]
  const creatures = draw([], mobs)
  assert.equal(view.dusk.depth, depth)
  assert.deepEqual(draw([apple], mobs), creatures)
  assert.equal(view.depth, depth)
})

test('offscreen and near-clipped loot skip depth processing and stale sprites', () => {
  const { view, draw, player } = scene()
  const sky = draw()
  assert.deepEqual(
    draw([
      { ...bag, z: 12 },
      { ...apple, x: 30 },
      { ...apple, z: 11.48 }
    ]),
    sky
  )
  assert.equal(view.depth, undefined)
  draw([bag])
  assert.deepEqual(draw(), sky)
  player.yaw = Math.PI / 2
  assert.notDeepEqual(draw([{ ...apple, x: 5.5, z: 11.5 }]), sky)
})
