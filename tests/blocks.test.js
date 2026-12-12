import test from 'node:test'
import assert from 'node:assert/strict'
import { blocks } from '../src/blocks.js'

test('block faces never overlap item sprites or animated water', () => {
  assert.deepEqual(
    blocks.slice(61, 64).map((b) => b.name),
    ['Crafting Table', 'Furnace', 'Chest']
  )
  const faces = blocks.slice(0, 64).flatMap(({ top, side, bottom }) => [top, side, bottom])
  for (const tile of faces) {
    assert.ok(Number.isInteger(tile) && tile >= 0 && tile < 224)
    assert.ok(tile < 160 || tile >= 192)
  }
  assert.ok(blocks.slice(0, 64).every((block) => !block.item))
})

test('inventory items use sprite tiles and preserve item IDs', () => {
  const items = blocks.slice(64)
  assert.equal(items.length, 14)
  assert.equal(blocks[70].name, 'Wooden Pickaxe')
  assert.equal(blocks[77].name, 'Wheat')
  items.forEach((item, index) => {
    assert.equal(item.item, true)
    assert.equal(item.side, 160 + index)
    assert.equal(item.side, item.top)
    assert.equal(item.side, item.bottom)
  })
})
