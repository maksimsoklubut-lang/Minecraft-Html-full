import test from 'node:test'
import assert from 'node:assert/strict'
import { add, remove, amount, recipes, canCraft, craft, durability, mine } from '../src/items.js'

const empty = (size) => Array(size).fill(null)
const stack = (id, count, wear = 0) => ({ id, count, wear })
function find(station, output, input) {
  const match = recipes.find(
    (r) => r.station === station && r.output === output && r.inputs.some(([id]) => id === input)
  )
  assert.ok(match, 'Missing recipe for ' + output + ' from ' + input)
  return match
}

test('storage fills existing stacks first, reports overflow and removes across slots', () => {
  const pack = [null, stack(4, 62), stack(7, 1)]
  assert.equal(add(pack, 4, 70), 4)
  assert.deepEqual(pack, [stack(4, 64), stack(4, 64), stack(7, 1)])
  assert.equal(amount(pack, 4), 128)
  const before = structuredClone(pack)
  assert.equal(remove(pack, 4, 129), false)
  assert.equal(remove(pack, 4, -1), false)
  assert.deepEqual(pack, before)
  assert.ok(remove(pack, 4, 67))
  assert.deepEqual(pack, [null, stack(4, 61), stack(7, 1)])
})

test('vegetables, cooked food and bowls stack to 64 while growing crops stay out of storage', () => {
  for (const id of [86, 87, 88, 89, 90]) {
    const pack = empty(1)
    assert.equal(add(pack, id, 65), 1)
    assert.deepEqual(pack, [stack(id, 64)])
  }
  for (const id of [0, 80, 84, 85, 86.5, '87', 91, 94, 95, 98, 99]) {
    const pack = empty(1)
    assert.equal(add(pack, id), 1)
    assert.deepEqual(pack, [null])
  }
})

test('young crops return their seed, ripe carrots and potatoes yield three roots', () => {
  for (const [first, seed] of [
    [81, 78],
    [91, 86],
    [95, 87]
  ]) {
    for (let id = first; id < first + 3; id++) {
      assert.deepEqual(mine(id), { seconds: 0.1, drop: seed, count: 1 })
    }
    const expected = seed === 78 ? { drop: 77, count: 1 } : { drop: seed, count: 3 }
    assert.deepEqual(mine(first + 3, 79), { seconds: 0.1, ...expected })
  }
})

test('three matching planks make four bowls at a table and stew requires a cooked potato', () => {
  for (const plank of [9, 35, 36]) {
    const bowls = find('table', 89, plank)
    assert.deepEqual(bowls.inputs, [[plank, 3]])
    const pack = [stack(plank, 3), stack(86, 1), stack(87, 1)]
    assert.ok(craft(pack, bowls))
    assert.deepEqual(pack[0], stack(89, 4))
    const stew = find('hand', 90, 89)
    const before = structuredClone(pack)
    assert.equal(craft(pack, stew), false)
    assert.deepEqual(pack, before)
    pack[2] = stack(88, 1)
    assert.ok(craft(pack, stew))
    assert.deepEqual(pack.filter(Boolean), [stack(89, 3), stack(90, 1)])
  }
})

test('tools keep individual wear and never stack', () => {
  const pack = empty(2)
  assert.equal(add(pack, 70, 3, 7), 1)
  assert.deepEqual(pack, [stack(70, 1, 7), stack(70, 1, 7)])
  pack[0].wear++
  assert.equal(pack[1].wear, 7)
  assert.equal(durability(9), 0)
  assert.ok(durability(70) < durability(71) && durability(71) < durability(72))
  assert.equal(durability(72), durability(75))
})

test('crafting checks capacity after consumption and rolls back partial output', () => {
  const planks = find('hand', 9, 4)
  const pack = [stack(4, 2), stack(9, 62)]
  const before = structuredClone(pack)
  assert.equal(canCraft(pack, planks), false)
  assert.equal(craft(pack, planks), false)
  assert.deepEqual(pack, before)
  remove(pack, 4)
  assert.equal(canCraft(pack, planks), true)
  assert.equal(amount(pack, 4), 1)
  assert.ok(craft(pack, planks))
  assert.deepEqual(pack, [stack(9, 2), stack(9, 64)])
})

test('a late missing ingredient cannot consume an earlier ingredient', () => {
  const pick = find('table', 70, 9)
  const pack = [stack(9, 3), stack(64, 1)]
  assert.equal(craft(pack, pick), false)
  assert.deepEqual(pack, [stack(9, 3), stack(64, 1)])
})

test('all trees bootstrap a table, sticks, a wooden pick and chest', () => {
  for (const [log, plank] of [
    [4, 9],
    [19, 35],
    [21, 36]
  ]) {
    const pack = empty(8)
    add(pack, log, 5)
    for (let n = 0; n < 5; n++) assert.ok(craft(pack, find('hand', plank, log)))
    assert.ok(craft(pack, find('hand', 61, plank)))
    assert.ok(craft(pack, find('hand', 64, plank)))
    assert.ok(craft(pack, find('table', 70, plank)))
    assert.ok(craft(pack, find('table', 63, plank)))
    assert.equal(amount(pack, plank), 3)
    assert.equal(amount(pack, 64), 2)
    assert.equal(amount(pack, 70), 1)
  }
})

test('a furnace can use any log or coal and produces an iron pick upgrade', () => {
  const pack = empty(8)
  add(pack, 8, 8)
  assert.ok(craft(pack, find('table', 62, 8)))
  for (const fuel of [4, 19, 21, 66]) {
    add(pack, 15)
    const iron = find('furnace', 67, fuel)
    assert.equal(craft(pack, iron), false)
    add(pack, fuel)
    assert.ok(craft(pack, iron))
    assert.equal(amount(pack, fuel), 0)
  }
  add(pack, 64, 2)
  assert.ok(craft(pack, find('table', 72, 67)))
  assert.equal(amount(pack, 67), 1)
  assert.equal(amount(pack, 72), 1)
})

test('wheat compresses and unpacks losslessly and makes bread by hand', () => {
  const pack = [stack(77, 9)]
  assert.ok(craft(pack, find('table', 44, 77)))
  assert.ok(craft(pack, find('hand', 77, 44)))
  assert.deepEqual(pack, [stack(77, 9)])
  assert.equal(craft(pack, find('hand', 76, 77)), false) // no slot for bread
  pack.push(null)
  assert.ok(craft(pack, find('hand', 76, 77)))
  assert.deepEqual(pack, [stack(77, 6), stack(76, 1)])
})

test('every recipe converts its exact ingredients to its stated output', () => {
  for (const recipe of recipes) {
    const pack = empty(6)
    for (const [id, count] of recipe.inputs) assert.equal(add(pack, id, count), 0)
    assert.ok(canCraft(pack, recipe))
    assert.ok(craft(pack, recipe))
    assert.deepEqual(pack.filter(Boolean), [stack(recipe.output, recipe.count)])
  }
})

test('mining respects pick tiers, material drops and tool speed', () => {
  for (const id of [0, 6, 18]) assert.deepEqual(mine(id), { seconds: Infinity, drop: 0, count: 0 })
  assert.equal(mine(1).drop, 2)
  assert.equal(mine(3).count, 0)
  assert.equal(mine(3, 70).drop, 8)
  assert.equal(mine(14, 70).drop, 66)
  assert.equal(mine(15, 70).drop, 0)
  assert.equal(mine(15, 70).requiredTool, 71)
  assert.equal(mine(15, 71).drop, 15)
  assert.equal(mine(16, 72).drop, 16)
  assert.equal(mine(17, 71).drop, 0)
  assert.equal(mine(17, 72).drop, 69)
  assert.equal(mine(17, 75).drop, 0)
  assert.equal(mine(5).drop, 5)
  assert.equal(mine(25).drop, 78)
  assert.ok(mine(4, 75).seconds < mine(4, 73).seconds)
  assert.ok(mine(3, 72).seconds < mine(3, 70).seconds)
  assert.equal(mine(4, 72).seconds, mine(4).seconds)
})
