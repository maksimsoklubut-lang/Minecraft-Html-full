import test from 'node:test'
import assert from 'node:assert/strict'
import { blocks, isCrop, isPlant } from '../src/blocks.js'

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
  const items = blocks.filter((block) => block.item)
  assert.equal(items.length, 16)
  assert.equal(blocks[70].name, 'Wooden Pickaxe')
  assert.equal(blocks[77].name, 'Wheat')
  assert.equal(blocks[78].name, 'Wheat Seeds')
  assert.equal(blocks[79].name, 'Wooden Hoe')
  items.forEach((item, index) => {
    assert.equal(item.item, true)
    assert.equal(item.side, 160 + index)
    assert.equal(item.side, item.top)
    assert.equal(item.side, item.bottom)
  })
})

test('farm and furnace states reuse block faces without overlapping item sprites', () => {
  const states = blocks.slice(80)
  assert.equal(states.length, 6)
  assert.ok(states.every((b) => b.internal && !b.item))
  assert.deepEqual(
    states.map((b) => [b.top, b.side, b.bottom]),
    [
      [176, blocks[2].side, blocks[2].bottom],
      [177, 177, 177],
      [178, 178, 178],
      [179, 179, 179],
      [180, 180, 180],
      [blocks[62].top, 181, blocks[62].bottom]
    ]
  )
})

test('all four planted wheat stages count as plants, harvested wheat and seeds do not', () => {
  const ids = blocks.map((_, id) => id)
  assert.deepEqual(ids.filter(isCrop), [81, 82, 83, 84])
  assert.deepEqual(ids.filter(isPlant), [23, 24, 25, 30, 81, 82, 83, 84])
  assert.ok(ids.filter(isCrop).every((id) => blocks[id].name === 'Wheat'))
})
