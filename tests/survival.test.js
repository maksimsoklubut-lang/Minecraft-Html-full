import test from 'node:test'
import assert from 'node:assert/strict'
import { amount, craft, durability, recipes } from '../src/items.js'
import {
  eatSelected,
  moveStack,
  prepareSurvival,
  spend,
  stationFor,
  syncBelt,
  takeBlock,
  useAction
} from '../src/survival.js'
import { Vitals } from '../src/vitals.js'

const stack = (id, count = 1, wear = 0) => ({ id, count, wear })
const fresh = () =>
  prepareSurvival({ seed: 1, flat: true, edits: {}, slot: 0, hotbar: Array(9).fill(1) })

test('roots plant on soil, harvest ripe crops and cannot be eaten over young plants', () => {
  for (const id of [86, 87]) {
    assert.equal(useAction(id, 80), 'Plant')
    for (const target of [81, 93, 95, 85, 61, 62, 63]) assert.equal(useAction(id, target), 'Use')
    for (const target of [84, 94, 98]) assert.equal(useAction(id, target), 'Harvest')
    assert.equal(useAction(id, 94, true), 'Use')
    assert.equal(useAction(id, undefined), 'Eat')
    assert.equal(useAction(id, 1), 'Eat')
  }
  assert.equal(useAction(79, 29), 'Till')
  assert.equal(useAction(78, 80), 'Plant')
  assert.equal(useAction(88, 80), 'Eat')
  assert.equal(useAction(90, 62, true), 'Eat')
})

test('stew restores hunger and returns a bowl even when the last serving fills the pack', () => {
  const w = fresh()
  const vitals = new Vitals(w.vitals)
  w.pack = Array.from({ length: 36 }, () => stack(2, 64))
  w.pack[0] = stack(90, 2)
  syncBelt(w)
  w.vitals.hunger = 4
  const before = structuredClone(w)
  assert.match(eatSelected(w, vitals).error, /bowl/)
  assert.deepEqual(w, before)
  w.pack[1] = stack(89, 63)
  syncBelt(w)
  assert.equal(eatSelected(w, vitals).id, 90)
  assert.equal(w.vitals.hunger, 12)
  assert.deepEqual(w.pack[1], stack(89, 64))
  assert.deepEqual(w.pack[0], stack(90))
  assert.equal(eatSelected(w, vitals).id, 90)
  assert.equal(w.vitals.hunger, 20)
  assert.deepEqual(w.pack[0], stack(89))
  assert.equal(w.hotbar[0], 89)
  w.slot = 8
  w.pack[8] = stack(87)
  syncBelt(w)
  assert.match(eatSelected(w, vitals).error, /full/)
  assert.deepEqual(w.pack[8], stack(87))
  w.vitals.hunger = 19
  assert.equal(eatSelected(w, vitals).id, 87)
  assert.equal(w.hotbar[8], 0)
})

// Model one voxel with the same conditional write contract as the streaming world.
function voxel(id) {
  const hit = { x: -3, y: 65, z: 2, id }
  const world = {
    get: () => id,
    set(x, y, z, next) {
      assert.deepEqual([x, y, z, next], [-3, 65, 2, 0])
      id = next
      return true
    }
  }
  return { world, hit }
}

test('starting food and spending the last item stay in sync with the hotbar', () => {
  const w = fresh()
  assert.equal(w.pack.length, 36)
  assert.deepEqual(w.pack.filter(Boolean), [stack(65, 3)])
  assert.deepEqual(w.hotbar, [...Array(8).fill(0), 65])
  w.slot = 8
  spend(w)
  assert.deepEqual(w.pack[8], stack(65, 2))
  assert.equal(w.hotbar[8], 65)
  spend(w)
  spend(w)
  assert.equal(w.pack[8], null)
  assert.equal(w.hotbar[8], 0)
})

test('splitting, topping up and swapping stacks preserve quantities and individual tool wear', () => {
  const pack = [stack(4, 9), stack(70, 1, 23)]
  const chest = [null, stack(4, 62), stack(70, 1, 11)]
  moveStack(pack, 0, chest, 0, true)
  assert.deepEqual(chest[0], stack(4, 5))
  moveStack(chest, 0, chest, 1)
  assert.deepEqual(chest, [stack(4, 3), stack(4, 64), stack(70, 1, 11)])
  moveStack(pack, 0, pack, 0)
  moveStack(pack, 0, chest, 2, true)
  assert.deepEqual(pack[0], stack(4, 4))
  moveStack(pack, 1, chest, 2)
  assert.deepEqual(pack[1], stack(70, 1, 11))
  assert.deepEqual(chest[2], stack(70, 1, 23))
  moveStack(chest, 0, pack, 0)
  assert.equal(chest[0], null)
  assert.deepEqual(pack[0], stack(4, 7))
})

test('a chest cannot be collected until empty, then drops once and forgets only its own slots', () => {
  const w = fresh()
  const { world, hit } = voxel(63)
  const slots = (w.chests['-3,65,2'] = Array(27).fill(null))
  slots[26] = stack(71, 1, 102)
  w.chests['-3,65,3'] = Array(27).fill(null)
  w.pack[0] = stack(73)
  syncBelt(w)
  const before = structuredClone(w)
  assert.match(takeBlock(w, world, hit).error, /empty the chest/i)
  assert.deepEqual(w, before)
  assert.equal(world.get(), 63)
  moveStack(slots, 26, w.pack, 9)
  assert.deepEqual(takeBlock(w, world, hit), { loot: 63, broken: false })
  assert.equal(world.get(), 0)
  assert.deepEqual(Object.keys(w.chests), ['-3,65,3'])
  assert.ok(takeBlock(w, world, hit).error)
  assert.equal(amount(w.pack, 63), 1)
  assert.deepEqual(w.pack[9], stack(71, 1, 102))
  assert.equal(w.pack[0].wear, 1)
})

test('a full backpack leaves a furnace intact until a broken pick frees its slot', () => {
  const w = fresh()
  const { world, hit } = voxel(62)
  w.pack = Array.from({ length: 36 }, () => stack(2, 64))
  w.pack[0] = stack(70, 1, durability(70) - 2)
  syncBelt(w)
  const before = structuredClone(w)
  assert.match(takeBlock(w, world, hit).error, /full/i)
  assert.deepEqual(w, before)
  assert.equal(world.get(), 62)
  w.pack[0].wear++
  assert.deepEqual(takeBlock(w, world, hit), { loot: 62, broken: true })
  assert.deepEqual(w.pack[0], stack(62))
  assert.equal(w.hotbar[0], 62)
  assert.equal(world.get(), 0)
})

test('a failed world edit cannot award loot or consume the last tool use', () => {
  const w = fresh()
  const { world, hit } = voxel(17)
  w.pack[0] = stack(72, 1, durability(72) - 1)
  syncBelt(w)
  const before = structuredClone(w)
  world.set = () => false
  assert.ok(takeBlock(w, world, hit).error)
  assert.deepEqual(w, before)
})

test('mined stone, iron ore and coal can upgrade a wooden pick to an iron pick and collect diamonds', () => {
  const w = fresh()
  w.pack[0] = stack(70)
  w.pack[1] = stack(64, 4)
  syncBelt(w)
  function gather(id, n) {
    for (let i = 0; i < n; i++) {
      const { world, hit } = voxel(id)
      assert.ok(takeBlock(w, world, hit).loot)
    }
  }
  function make(station, output) {
    const recipe = recipes.find(
      (r) => r.station === stationFor(station) && r.output === output && r.count === 1
    )
    assert.ok(craft(w.pack, recipe))
    syncBelt(w)
    w.slot = w.hotbar.indexOf(output)
    assert.ok(w.slot >= 0)
  }
  gather(3, 11)
  gather(14, 3)
  make(61, 62)
  spend(w)
  make(61, 71)
  gather(15, 3)
  for (let i = 0; i < 3; i++) make(62, 67)
  make(61, 72)
  gather(17, 1)
  assert.equal(amount(w.pack, 69), 1)
  for (const id of [8, 15, 64, 66, 67]) assert.equal(amount(w.pack, id), 0)
  assert.deepEqual(
    [70, 71, 72].map((id) => w.pack.find((s) => s?.id === id).wear),
    [14, 3, 1]
  )
})
