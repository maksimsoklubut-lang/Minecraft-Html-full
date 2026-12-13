import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '../vendor/three.js'
import { blocks } from '../src/blocks.js'
import { LootView } from '../src/loot-view.js'

test('one loot mesh batches cubes, transparent sprites and marked packs relative to the camera', () => {
  const scene = new T.Scene()
  const atlas = new T.Texture()
  const view = new LootView(scene, atlas)
  const { mesh } = view
  const camera = new T.PerspectiveCamera()
  camera.position.set(1e8, 67, -1e8)
  const pos = { x: 1e8 + 0.5, y: 65, z: -1e8 - 1.25 }
  view.update(
    [
      { ...pos, id: 1 },
      { ...pos, id: 25 },
      { ...pos, id: 79 },
      { ...pos, items: [{ id: 65 }] }
    ],
    2,
    camera,
    1
  )
  assert.equal(scene.children.length, 1)
  assert.equal(mesh.material.uniforms.atlas.value, atlas)
  assert.equal(mesh.visible, true)
  assert.equal(mesh.geometry.instanceCount, 5)
  const { origin, tiles } = mesh.geometry.attributes
  assert.deepEqual(Array.from(tiles.array.slice(0, 3)), [
    blocks[1].side,
    blocks[1].top,
    blocks[1].bottom
  ])
  assert.deepEqual(
    Array.from({ length: 5 }, (_, i) => tiles.getW(i)),
    [0, 1, 1, 2, 3]
  )
  assert.equal(tiles.getX(3), blocks[63].side)
  assert.deepEqual(Array.from(origin.array.slice(0, 3)), [0.5, -2, -1.25])
  assert.deepEqual(origin.array.slice(12, 16), origin.array.slice(16, 20))
  assert.equal(origin.updateRanges[0].count, 20)
})

test('the loot batch stays bounded and reuses its buffers across worlds', () => {
  const scene = new T.Scene()
  const view = new LootView(scene, new T.Texture())
  const camera = new T.PerspectiveCamera()
  const { mesh } = view
  const { origin } = mesh.geometry.attributes
  const position = { x: 0, y: 65, z: -3 }
  view.update(Array(128).fill({ ...position, items: [{ id: 4 }] }), 3, camera, 1)
  assert.equal(mesh.geometry.instanceCount, 192)
  assert.equal(mesh.geometry.instanceCount, origin.count)
  view.update([])
  assert.equal(mesh.geometry.instanceCount, 0)
  assert.equal(mesh.visible, false)
  view.update([{ ...position, id: 65 }], 1, camera, 0)
  assert.equal(mesh.geometry.instanceCount, 1)
  assert.equal(mesh.geometry.attributes.origin, origin)
  assert.deepEqual(origin.updateRanges, [{ start: 0, count: 4 }])
})
