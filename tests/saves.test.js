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
    { id: 80 },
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
    { id: 75, count: 2 },
    { id: 79, count: 2 },
    { id: 79, wear: 60 }
  ]
  for (const change of invalid) {
    const pack = [...survival.pack]
    pack[35] = { id: 1, count: 1, wear: 0, ...change }
    assert.throws(() => validateWorld({ ...survival, pack }), /Invalid world/)
  }
  assert.throws(() => validateWorld({ ...survival, pack: [] }), /inventory size/)
  assert.throws(() => validateWorld({ ...survival, hotbar: Array(9).fill(0) }), /alignment/)
  assert.throws(() => validateWorld({ ...survival, hotbar: Array(9).fill(80) }), /hotbar/)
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

const farm = {
  ...survival,
  hotbar: [78, 79, 0, 0, 0, 0, 0, 0, 0],
  pack: [{ id: 78, count: 64, wear: 0 }, { id: 79, count: 1, wear: 59 }, ...Array(34).fill(null)],
  clock: 100.25,
  edits: {
    ...survival.edits,
    '-1,-2': { 16639: 80, 16895: 84 },
    '1,0': { 16640: 85 }
  },
  crops: { '-1,65,-17': { planted: 0.25, duration: 30 } },
  furnaces: { '16,65,0': { id: 67, count: 2, finish: 106.5 } }
}

test('Survival imports preserve farm tools, mature crops and active or completed furnace timers', () => {
  const input = structuredClone(farm)
  input.crops['-1,65,-17'].extra = true
  input.furnaces['16,65,0'].extra = true
  const output = validateWorld(input)
  assert.deepEqual(output, farm)
  assert.notEqual(output.crops['-1,65,-17'], input.crops['-1,65,-17'])
  assert.notEqual(output.furnaces['16,65,0'], input.furnaces['16,65,0'])
  const ready = structuredClone(farm)
  ready.edits['1,0'][16640] = 62
  ready.furnaces['16,65,0'].finish = 99
  ready.crops['-1,65,-17'] = { planted: 100.25, duration: 60 }
  ready.edits['-1,-2'][16895] = 81
  assert.deepEqual(validateWorld(ready), ready)
  assert.deepEqual(validateWorld({ ...survival, clock: 0 }), { ...survival, clock: 0 })
})

test('imports reject invalid clocks, malformed timers and noncanonical positions', () => {
  for (const clock of [undefined, -1, null, NaN, Infinity, '0']) {
    assert.throws(() => validateWorld({ ...survival, clock, crops: {} }), /clock/)
    assert.throws(() => validateWorld({ ...survival, clock, furnaces: {} }), /clock/)
  }
  for (const kind of ['crops', 'furnaces']) {
    for (const entry of [
      null,
      [],
      1,
      JSON.parse('{"__proto__":{}}'),
      { '1,2.1,3': {} },
      { '-0,1,2': {} }
    ])
      assert.throws(() => validateWorld({ ...survival, clock: 0, [kind]: entry }), /Invalid world/)
  }
  for (const bad of [
    { planted: -1 },
    { planted: 101 },
    { planted: NaN },
    { duration: 0 },
    { duration: '30' }
  ]) {
    const crop = { ...farm.crops['-1,65,-17'], ...bad }
    assert.throws(
      () => validateWorld({ ...farm, crops: { '-1,65,-17': crop } }),
      /planting time|growth duration/
    )
  }
  for (const bad of [{ id: 65 }, { count: 65 }, { count: 0 }, { finish: Infinity }, { finish: 109 }]) {
    const furnace = { ...farm.furnaces['16,65,0'], ...bad }
    assert.throws(() => validateWorld({ ...farm, furnaces: { '16,65,0': furnace } }), /furnace contents/)
  }
})

test('only Survival edits can contain farm blocks and timers must match their exact cells', () => {
  for (const id of [80, 81, 82, 83, 84, 85, 91, 92, 93, 94, 95, 96, 97, 98]) {
    assert.throws(() => validateWorld({ ...world, edits: { '0,0': { 1: id } } }), /block type/)
    if (id !== 80)
      assert.throws(() => validateWorld({ ...survival, edits: { '0,0': { 1: id } } }), /block timer/)
  }
  for (const id of [64, 78, 79, 86, 87, 88, 89, 90, 91.5, '95', 99])
    assert.throws(() => validateWorld({ ...survival, edits: { '0,0': { 1: id } } }), /block type/)
  for (const crops of [undefined, {}, { '-2,65,-17': farm.crops['-1,65,-17'] }])
    assert.throws(() => validateWorld({ ...farm, crops }), /block timer/)
  assert.throws(() => validateWorld({ ...farm, furnaces: {} }), /block timer/)
  for (const [chunk, index, field] of [
    ['-1,-2', 16639, /farmland/],
    ['-1,-2', 16895, /crop block/],
    ['1,0', 16640, /furnace block/]
  ]) {
    const input = structuredClone(farm)
    input.edits[chunk][index] = 0
    assert.throws(() => validateWorld(input), field)
  }
})

test('each crop timer must match the crop family on farmland, with legacy wheat supported', () => {
  const key = '-1,65,-17'
  assert.deepEqual(validateWorld(farm), farm)
  for (const [seed, first] of [
    [78, 81],
    [86, 91],
    [87, 95]
  ]) {
    const saved = structuredClone(farm)
    const plot = saved.edits['-1,-2']
    saved.crops[key].seed = seed
    for (let stage = 0; stage < 4; stage++) {
      plot[16895] = first + stage
      assert.deepEqual(validateWorld(saved), saved)
    }
    plot[16639] = 2
    assert.throws(() => validateWorld(saved), /farmland/)
    plot[16639] = 80
    for (const bad of [undefined, null, String(seed), 78, 86, 87, 88, 90]) {
      if (bad === seed || (seed === 78 && bad === undefined)) continue
      saved.crops[key].seed = bad
      assert.throws(() => validateWorld(saved), /crop seed/)
    }
  }
})

test('baked potatoes can wait in a furnace and raw ingredients cannot be queued as output', () => {
  const saved = structuredClone(farm)
  const batch = saved.furnaces['16,65,0']
  batch.id = 88
  assert.deepEqual(validateWorld(saved), saved)
  for (const id of [86, 87, 89, 90]) {
    batch.id = id
    assert.throws(() => validateWorld(saved), /furnace contents/)
  }
})

const ground = { x: -0.75, y: 66.125, z: 31.25 }
const dropped = { ...ground, id: 79, count: 1, wear: 42, delay: 0.75 }
const lost = {
  ...ground,
  items: [
    { id: 78, count: 64, wear: 0 },
    { id: 72, count: 1, wear: 250 }
  ]
}

test('vegetables, cooked food and bowls round-trip in every Survival storage location', () => {
  const items = [86, 87, 88, 89, 90].map((id) => ({ id, count: 64, wear: 0 }))
  const input = {
    ...survival,
    pack: [...items, ...Array(31).fill(null)],
    hotbar: [...items.map((s) => s.id), 0, 0, 0, 0],
    chests: { '-1,255,0': [...items, ...Array(22).fill(null)] },
    drops: items.map((item) => ({ ...ground, ...item, delay: 0 })),
    lostPacks: [{ ...ground, items }]
  }
  assert.deepEqual(validateWorld(JSON.parse(JSON.stringify(input))), input)
  for (const id of [80, 84, 85, '86', 87.5, 91, 98, 99]) {
    const bad = { id, count: 1, wear: 0 }
    assert.throws(() => validateWorld({ ...input, hotbar: Array(9).fill(id) }), /hotbar items/)
    for (const fields of [
      { pack: [...input.pack.slice(0, 35), bad] },
      { chests: { '-1,255,0': [bad, ...Array(26).fill(null)] } },
      { lostPacks: [{ ...ground, items: [bad] }] },
      { drops: [{ ...ground, ...bad, delay: 0 }] }
    ])
      assert.throws(() => validateWorld({ ...input, ...fields }), /item ID/)
  }
  for (const item of items)
    assert.throws(() => validateWorld({ ...world, hotbar: Array(9).fill(item.id) }), /hotbar items/)
})

test('Survival imports preserve dropped tools, recovery packs and the death rule without sharing data', () => {
  const saved = { ...farm, keepInventory: false, drops: [dropped], lostPacks: [lost] }
  const input = JSON.parse(JSON.stringify(saved))
  input.drops[0].vx = 1
  input.drops[0].items = []
  input.lostPacks[0].extra = true
  input.lostPacks[0].items[0].extra = true
  const restored = validateWorld(input)
  assert.deepEqual(restored, saved)
  assert.notEqual(restored.drops, input.drops)
  assert.notEqual(restored.drops[0], input.drops[0])
  assert.notEqual(restored.lostPacks, input.lostPacks)
  assert.notEqual(restored.lostPacks[0], input.lostPacks[0])
  assert.notEqual(restored.lostPacks[0].items, input.lostPacks[0].items)
  assert.notEqual(restored.lostPacks[0].items[0], input.lostPacks[0].items[0])
  assert.deepEqual(validateWorld(restored), saved)
})

test('old worlds, partial Survival upgrades and Creative imports retain their own fields', () => {
  for (const fields of [{}, { keepInventory: true }, { drops: [] }, { lostPacks: [] }]) {
    const input = { ...survival, ...fields }
    assert.deepEqual(validateWorld(input), input)
  }
  assert.deepEqual(
    validateWorld({ ...world, keepInventory: true, drops: [dropped], lostPacks: [lost] }),
    world
  )
})

test('loot limits accept boundary values and reject excessive counts, invalid rules and pickup delays', () => {
  const saved = {
    ...survival,
    drops: Array(192).fill({ ...dropped, y: 0, delay: 0 }),
    lostPacks: Array(32).fill({ ...lost, y: 300, items: Array(36).fill(lost.items[0]) })
  }
  saved.drops[191] = { ...dropped, delay: 2 }
  assert.deepEqual(validateWorld(saved), saved)
  for (const keepInventory of [null, 1, 'false', {}])
    assert.throws(() => validateWorld({ ...survival, keepInventory }), /keep inventory/)
  for (const drops of [null, {}, Array(193).fill(dropped), Array(2), [null]])
    assert.throws(() => validateWorld({ ...survival, drops }), /Invalid world/)
  for (const lostPacks of [false, null, {}, Array(33).fill(lost), Array(2), [[]]])
    assert.throws(() => validateWorld({ ...survival, lostPacks }), /Invalid world/)
  for (const delay of [undefined, '1', null, NaN, Infinity, -0.1, 2.001])
    assert.throws(() => validateWorld({ ...survival, drops: [{ ...dropped, delay }] }), /pickup delay/)
})

test('all loot needs finite coordinates and nonempty stacks with valid tool wear', () => {
  for (const bad of [
    { x: 2 ** 31 },
    { z: -(2 ** 31) },
    { z: '1' },
    { y: -0.01 },
    { y: 300.01 },
    { x: NaN },
    { z: Infinity },
    { y: null },
    { y: undefined }
  ]) {
    assert.throws(() => validateWorld({ ...survival, drops: [{ ...dropped, ...bad }] }), /loot position/)
    assert.throws(
      () => validateWorld({ ...survival, lostPacks: [{ ...lost, ...bad }] }),
      /loot position/
    )
  }
  for (const bad of [{ id: 80 }, { wear: 60 }, { count: 2 }, { count: 0 }, { id: 1, wear: 1 }]) {
    const item = { ...dropped, ...bad }
    assert.throws(() => validateWorld({ ...survival, drops: [item] }), /Invalid world/)
    assert.throws(
      () => validateWorld({ ...survival, lostPacks: [{ ...lost, items: [item] }] }),
      /Invalid world/
    )
  }
  for (const items of [null, {}, [], [null], Array(2), Array(37).fill(lost.items[0])])
    assert.throws(() => validateWorld({ ...survival, lostPacks: [{ ...lost, items }] }), /Invalid world/)
})
