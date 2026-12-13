import test from 'node:test'
import assert from 'node:assert/strict'
import { amount, recipes } from '../src/items.js'
import { canQueue, collect, enqueue, furnaceState, SECONDS, validFurnace } from '../src/furnace.js'

const stack = (id, count = 1) => ({ id, count, wear: 0 })
const world = (...pack) => ({ clock: 0, furnaces: {}, pack })
const key = '-3,66,2'
const smelting = recipes.filter((recipe) => recipe.station === 'furnace')
const iron = smelting.find((r) => r.output === 67 && r.count === 1 && r.inputs[1][0] === 66)
const batch = smelting.find((r) => r.output === 67 && r.count === 8)
const glass = smelting.find((r) => r.output === 10 && r.count === 1 && r.inputs[1][0] === 66)

test('all logs or coal bake a potato and one coal cooks a batch in stages', () => {
  const baking = smelting.filter((r) => r.output === 88)
  for (const fuel of [4, 19, 21, 66]) {
    const one = baking.find((r) => r.count === 1 && r.inputs[1][0] === fuel)
    const w = world(stack(87), stack(fuel))
    assert.ok(enqueue(w, key, one))
    assert.ok(validFurnace(w.furnaces[key], w.clock))
    assert.equal(collect(w, key), 0)
    w.clock = SECONDS
    assert.equal(collect(w, key), 1)
    assert.deepEqual(w.pack.filter(Boolean), [stack(88)])
  }
  const w = world(stack(87, 8), stack(66), stack(15), stack(66))
  assert.ok(
    enqueue(
      w,
      key,
      baking.find((r) => r.count === 8)
    )
  )
  assert.equal(amount(w.pack, 66), 1)
  assert.equal(amount(w.pack, 87), 0)
  w.clock = SECONDS * 2.5
  assert.equal(collect(w, key), 2)
  assert.equal(canQueue(w, key, iron), false)
  w.clock = SECONDS * 8
  assert.equal(collect(w, key), 6)
  assert.equal(amount(w.pack, 88), 8)
  assert.equal(canQueue(w, key, iron), true)
})

test('all smelting variants reserve inputs and fuel immediately, with no instant output', () => {
  for (const recipe of smelting) {
    const w = world(...recipe.inputs.map(([id, count]) => stack(id, count)))
    const before = structuredClone(w)
    assert.ok(canQueue(w, key, recipe))
    assert.deepEqual(w, before)
    assert.ok(enqueue(w, key, recipe))
    assert.ok(w.pack.every((slot) => slot === null))
    assert.equal(collect(w, key), 0)
    assert.deepEqual(furnaceState(w, key), {
      id: recipe.output,
      count: recipe.count,
      pending: recipe.count,
      ready: 0,
      remaining: 4,
      progress: 0
    })
    w.clock = SECONDS * recipe.count
    assert.equal(collect(w, key), recipe.count)
    assert.equal(amount(w.pack, recipe.output), recipe.count)
    assert.equal(collect(w, key), 0)
    assert.equal(furnaceState(w, key), null)
  }
})

test('a saved batch keeps both finished items and partial progress while new orders append', () => {
  const w = world(stack(15, 2), stack(15, 7), stack(66, 2))
  w.clock = 10
  assert.ok(enqueue(w, key, batch))
  w.clock = 20
  const restored = JSON.parse(JSON.stringify(w))
  assert.ok(enqueue(restored, key, iron))
  assert.deepEqual(furnaceState(restored, key), {
    id: 67,
    count: 9,
    ready: 2,
    pending: 7,
    remaining: 2,
    progress: 0.5
  })
  assert.equal(collect(restored, key), 2)
  assert.deepEqual(restored.furnaces[key], { id: 67, count: 7, finish: 46 })
  restored.clock = 22
  assert.equal(collect(restored, key), 1)
  restored.clock = 46
  assert.equal(furnaceState(restored, key).progress, 1)
  assert.equal(furnaceState(restored, key).remaining, 0)
  assert.equal(collect(restored, key), 6)
  assert.equal(amount(restored.pack, 67), 9)
})

test('full inventory stores the output in the furnace and permits partial collection', () => {
  const w = world(stack(15, 10), stack(66, 3), stack(67, 64))
  assert.ok(enqueue(w, key, batch))
  w.clock = 40
  assert.equal(collect(w, key), 0)
  w.pack[2].count = 61
  assert.equal(collect(w, key), 3)
  assert.equal(w.pack[2].count, 64)
  assert.deepEqual(w.furnaces[key], { id: 67, count: 5, finish: 32 })
  assert.ok(enqueue(w, key, iron))
  assert.equal(w.furnaces[key].finish, 44)
  w.pack[2] = null
  assert.equal(collect(w, key), 5)
  assert.equal(furnaceState(w, key).pending, 1)
})

test('missing fuel, other stations, mixed outputs and overflow leave the order and pack untouched', () => {
  const w = world(stack(15, 64), stack(15), stack(7), stack(66, 12))
  for (let i = 0; i < 8; i++) assert.ok(enqueue(w, key, batch))
  function refused(recipe) {
    const before = structuredClone(w)
    assert.equal(canQueue(w, key, recipe), false)
    assert.equal(enqueue(w, key, recipe), false)
    assert.deepEqual(w, before)
  }
  refused(iron)
  w.clock = 4
  assert.equal(collect(w, key), 1)
  refused(glass)
  const other = '3,66,2'
  assert.ok(enqueue(w, other, glass))
  w.clock = 256
  assert.equal(collect(w, other), 1)
  assert.equal(collect(w, key), 63)
  refused(recipes.find((r) => r.station === 'hand'))
  refused({ ...iron, inputs: [] })
  w.pack = [stack(15)]
  refused(iron)
})

test('fractional game clocks keep queued batches valid and ready at their deadlines', () => {
  const w = world(stack(15, 64), stack(66, 64))
  w.clock = 0.33
  for (let i = 0; i < 64; i++) assert.ok(enqueue(w, key, iron))
  assert.ok(validFurnace(w.furnaces[key], w.clock))
  for (let i = 1; i <= 64; i++) {
    w.clock = 0.33 + i * SECONDS
    assert.equal(furnaceState(w, key).ready, i)
  }
})

test('imports reject invalid output, stack sizes and impossible deadlines', () => {
  const entry = { id: 67, count: 8, finish: 32 }
  assert.ok(validFurnace(entry, 0))
  assert.ok(validFurnace(entry, 200))
  for (const clock of [undefined, -1, Infinity, NaN]) assert.equal(validFurnace(entry, clock), false)
  for (const value of [null, [], 0, undefined]) assert.equal(validFurnace(value, 0), false)
  for (const change of [
    { id: 69 },
    { id: '67' },
    { count: 0 },
    { count: 65, finish: 260 },
    { count: 1.5 },
    { finish: -1 },
    { finish: 31 },
    { finish: 33 },
    { finish: NaN },
    { finish: Infinity }
  ])
    assert.equal(validFurnace({ ...entry, ...change }, 0), false)
})
