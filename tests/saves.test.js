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
    { '2,0': { 5: 64 } },
    { '1.5,0': {} },
    { '02,0': {} },
    JSON.parse('{"__proto__":{}}'),
    JSON.parse('{"1,2":{"__proto__":0}}')
  ])
    assert.throws(() => validateWorld({ ...world, edits }), /Invalid world/)
})

const survival = {
  ...world,
  mode: 'survival',
  hotbar: [70, 77, 0, 0, 0, 0, 0, 0, 0],
  pack: [{ id: 70, count: 1, wear: 42 }, { id: 77, count: 64, wear: 0 }, ...Array(34).fill(null)],
  vitals: { health: 15.5, hunger: 0, air: 9.75 },
  chests: { '-1,255,0': [...Array(26).fill(null), { id: 75, count: 1, wear: 250 }] },
  edits: { '-1,0': { 65535: 63 } }
}

test('creative worlds support new blocks and strip survival-only fields', () => {
  const creative = { ...world, mode: 'creative', hotbar: Array(9).fill(63), edits: survival.edits }
  assert.deepEqual(validateWorld({ ...survival, ...creative }), creative)
  for (const mode of [null, 0, 'hardcore'])
    assert.throws(() => validateWorld({ ...world, mode }), /game mode/)
  assert.throws(() => validateWorld({ ...creative, hotbar: Array(9).fill(64) }), /hotbar/)
})

test('survival imports keep item wear, fractional vitals and optional fall height', () => {
  for (const data of [survival, { ...survival, peakY: null }, { ...survival, peakY: 214.75 }]) {
    assert.deepEqual(validateWorld(JSON.parse(JSON.stringify(data))), data)
  }
  const input = structuredClone(survival)
  input.pack[0].extra = true
  input.chests['-1,255,0'][26].extra = true
  input.vitals.extra = true
  const parsed = validateWorld(input)
  assert.deepEqual(parsed, survival)
  assert.notEqual(parsed.chests['-1,255,0'][26], input.chests['-1,255,0'][26])
  assert.notEqual(parsed.pack[0], input.pack[0])
  assert.notEqual(parsed.vitals, input.vitals)
})

test('survival imports reject invalid stacks, duplicate tools and mismatched hotbars', () => {
  const invalid = [
    { id: 0 },
    { id: 78 },
    { id: '1' },
    { count: 0 },
    { count: 65 },
    { count: 1.5 },
    { wear: -1 },
    { wear: 1 },
    { id: 75, wear: 251 },
    { id: 70, wear: 60 },
    { wear: 0.1 },
    { id: 70, count: 2 },
    { id: 75, count: 2 }
  ]
  for (const change of invalid) {
    const pack = [...survival.pack]
    pack[35] = { id: 1, count: 1, wear: 0, ...change }
    assert.throws(() => validateWorld({ ...survival, pack }), /Invalid world/)
  }
  assert.throws(() => validateWorld({ ...survival, pack: [] }), /inventory size/)
  assert.throws(() => validateWorld({ ...survival, hotbar: Array(9).fill(0) }), /alignment/)
  assert.throws(() => validateWorld({ ...survival, hotbar: Array(9).fill(78) }), /hotbar/)
})

test('chests require valid world coordinates and exactly 27 validated slots', () => {
  const slots = survival.chests['-1,255,0']
  for (const key of ['0,-1,2', '1,256,2', '0,1', '0,2.5,1', '0,02,2', '__proto__']) {
    assert.throws(() => validateWorld({ ...survival, chests: { [key]: slots } }), /chest position/)
  }
  for (const bad of [null, Array(28).fill(null), [false, ...slots.slice(1)]]) {
    assert.throws(() => validateWorld({ ...survival, chests: { '0,0,0': bad } }), /inventory/)
  }
})

test('survival vitals and fall height must be bounded and finite', () => {
  for (const bad of [
    { health: 21 },
    { health: NaN },
    { hunger: -1 },
    { air: Infinity },
    { air: 10.1 }
  ]) {
    const vitals = { ...survival.vitals, ...bad }
    assert.throws(() => validateWorld({ ...survival, vitals }), /Invalid world/)
  }
  for (const peakY of [-1, 301, '1', Infinity]) {
    assert.throws(() => validateWorld({ ...survival, peakY }), /fall height/)
  }
})
