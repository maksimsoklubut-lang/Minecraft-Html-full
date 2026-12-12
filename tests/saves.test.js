import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validateWorld } from '../src/saves.js'

const world = {
  id: '01234567-89ab-cdef-0123-456789abcdef',
  name: 'Birch Grove',
  seed: -2147483648,
  updated: 1700000000000,
  flat: false,
  player: { x: -0.75, y: 66, z: 32, yaw: 2, pitch: -0.2, flying: false },
  time: 0.3,
  hotbar: [1, 7, 9, 23, 24, 25, 30, 45, 60],
  slot: 8,
  edits: { '-1,2': { 0: 0, 65535: 60 } }
}

test('import preserves removed blocks, negative chunks and unvisited worlds', () => {
  assert.deepEqual(validateWorld(JSON.parse(JSON.stringify(world))), world)
  const fresh = { ...world, player: null, edits: {}, seed: 2147483647 }
  assert.deepEqual(validateWorld(fresh), fresh)
})

test('import strips unknown fields and does not share mutable data', () => {
  const imported = validateWorld({
    ...world,
    name: ' Birch Grove ',
    extra: true,
    player: { ...world.player, extra: true }
  })
  assert.deepEqual(imported, world)
  assert.notEqual(imported.player, world.player)
  assert.notEqual(imported.hotbar, world.hotbar)
  assert.notEqual(imported.edits['-1,2'], world.edits['-1,2'])
})

test('invalid player, metadata and inventory values are refused', () => {
  const bad = [
    { name: ' ' },
    { updated: 'today' },
    { seed: 2147483648 },
    { seed: 1.1 },
    { slot: 9 },
    { player: { ...world.player, x: Infinity } },
    { flat: 1 },
    { time: 1.01 },
    { hotbar: [] },
    { hotbar: Array(9).fill(0) }
  ]
  for (const change of bad) assert.throws(() => validateWorld({ ...world, ...change }), /Invalid world/)
})

test('invalid chunks cannot inject object keys or write outside a chunk', () => {
  for (const edits of [
    null,
    [],
    { '2,0': [] },
    { '2,0': { 65536: 1 } },
    { '2,0': { 5: 61 } },
    { '1.5,0': {} },
    { '02,0': {} },
    JSON.parse('{"__proto__":{}}'),
    JSON.parse('{"1,2":{"__proto__":0}}')
  ])
    assert.throws(() => validateWorld({ ...world, edits }), /Invalid world/)
})
