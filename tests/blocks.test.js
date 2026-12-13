import test from 'node:test'
import assert from 'node:assert/strict'
import { blocks, isCrop, isInventoryItem, isPlant } from '../src/blocks.js'

test('block faces never overlap item sprites or animated water', () => {
  assert.deepEqual(
    blocks.slice(61, 64).map((b) => b.name),
    ['Crafting Table', 'Furnace', 'Chest']
  )
  const sprites = new Set(blocks.filter((b) => b.item).map((b) => b.top))
  const faces = blocks.filter((b) => !b.item).flatMap(({ top, side, bottom }) => [top, side, bottom])
  for (const tile of faces) {
    assert.ok(Number.isInteger(tile) && tile >= 0 && tile < 224)
    assert.ok(!sprites.has(tile))
  }
  assert.ok(blocks.slice(0, 64).every((block) => !block.item))
})

test('inventory items use sprite tiles and preserve item IDs', () => {
  const items = blocks.filter((block) => block.item)
  assert.equal(items.length, 21)
  assert.equal(blocks[70].name, 'Wooden Pickaxe')
  assert.equal(blocks[77].name, 'Wheat')
  assert.equal(blocks[78].name, 'Wheat Seeds')
  assert.equal(blocks[79].name, 'Wooden Hoe')
  assert.deepEqual(
    blocks.slice(86, 91).map((item) => item.name),
    ['Carrot', 'Potato', 'Baked Potato', 'Bowl', 'Vegetable Stew']
  )
  items.forEach((item, index) => {
    assert.equal(item.item, true)
    assert.equal(item.side, index < 16 ? 160 + index : 144 + index - 16)
    assert.equal(item.side, item.top)
    assert.equal(item.side, item.bottom)
  })
})

test('farm and furnace states reuse block faces without overlapping item sprites', () => {
  const states = blocks.filter((block) => block.internal)
  assert.equal(states.length, 14)
  assert.ok(states.every((b) => b.internal && !b.item))
  assert.deepEqual(
    states.map((b) => [b.top, b.side, b.bottom]),
    [
      [176, blocks[2].side, blocks[2].bottom],
      [177, 177, 177],
      [178, 178, 178],
      [179, 179, 179],
      [180, 180, 180],
      [blocks[62].top, 181, blocks[62].bottom],
      ...Array.from({ length: 8 }, (_, i) => Array(3).fill(182 + i))
    ]
  )
})

test('all four stages of each crop count as plants, harvested items do not', () => {
  const ids = blocks.map((_, id) => id)
  const crops = [81, 82, 83, 84, 91, 92, 93, 94, 95, 96, 97, 98]
  assert.deepEqual(ids.filter(isCrop), crops)
  assert.deepEqual(ids.filter(isPlant), [23, 24, 25, 30, ...crops])
  assert.deepEqual(
    crops.map((id) => blocks[id].name),
    ['Wheat', 'Carrots', 'Potatoes'].flatMap((name) => Array(4).fill(name))
  )
  assert.ok(crops.every((id) => blocks[id].sound === 'grass'))
})

test('only placeable blocks and actual inventory sprites have valid stack IDs', () => {
  const ids = Array.from({ length: 100 }, (_, id) => id)
  assert.deepEqual(ids.filter(isInventoryItem), [
    ...Array.from({ length: 79 }, (_, i) => i + 1),
    86,
    87,
    88,
    89,
    90
  ])
  for (const id of [-1, 86.5, 95.5, '86', '94', NaN, Infinity, null, {}, undefined]) {
    assert.equal(isInventoryItem(id), false)
    assert.equal(isCrop(id), false)
  }
})
