import { Player } from '../src/player.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { collect, enqueue, furnaceState } from '../src/furnace.js'
import { rootAt } from '../src/crops.js'
import { amount, recipes } from '../src/items.js'
import { LiteWorld } from '../src/lite-world.js'
import { Production } from '../src/production.js'
import { validateWorld } from '../src/saves.js'
import { prepareSurvival, syncBelt, takeBlock } from '../src/survival.js'

const stack = (id, count = 1) => ({ id, count, wear: 0 })
const plot = '-6,65,-10'
const furnace = '-8,65,-10'
const save = (w) => validateWorld(JSON.parse(JSON.stringify(w)))

function fresh() {
  const w = prepareSurvival({
    id: 'farm',
    name: 'Field',
    seed: 35,
    flat: true,
    player: null,
    updated: 1,
    time: 0.1,
    slot: 0,
    hotbar: Array(9).fill(0),
    edits: {}
  })
  w.pack[0] = stack(79)
  w.pack[1] = stack(78)
  syncBelt(w)
  return w
}

// One real Superflat chunk on the negative side of both coordinate axes.
// Radius zero makes eviction and regeneration synchronous.
function open(t, w = fresh()) {
  const world = new LiteWorld(w)
  t.after(() => world.dispose())
  const production = new Production(w, world)
  world.move(-6, -10, 0)
  const hit = (y, x = -6) => ({ x, y, z: -10, id: world.get(x, y, -10), ny: 1 })
  const mine = (y, x) => takeBlock(w, world, hit(y, x))
  function sow() {
    w.slot = 0
    production.use(hit(64))
    assert.equal(hit(64).id, 80)
    w.slot = 1
    production.use(hit(64))
    assert.equal(hit(65).id, 81)
  }
  return { w, world, production, hit, mine, sow }
}

test('a dry plot grows through four stages, yields wheat and two seeds and stays tilled', (t) => {
  const { w, production, hit, mine, sow } = open(t)
  sow()
  assert.equal(w.pack[0].wear, 1)
  assert.equal(w.pack[1], null)
  assert.equal(w.hotbar[1], 0)
  assert.equal(w.crops[plot].duration, 60)
  production.advance(21)
  assert.equal(hit(65).id, 82)
  production.advance(20)
  assert.equal(hit(65).id, 83)
  production.advance(19)
  assert.equal(hit(65).id, 84)
  assert.equal(mine(65).loot, 77)
  assert.equal(amount(w.pack, 77), 1)
  assert.equal(amount(w.pack, 78), 2)
  assert.equal(hit(65).id, 0)
  assert.equal(hit(64).id, 80)
  assert.equal(w.crops[plot], undefined)
  assert.deepEqual(save(w), w)
})

test('old saves gain timers on load and a wet plot keeps its remaining time across export', (t) => {
  const legacy = fresh()
  delete legacy.clock
  delete legacy.crops
  delete legacy.furnaces
  const farm = open(t, save(legacy))
  assert.equal(farm.w.clock, 0)
  assert.deepEqual(farm.w.furnaces, {})
  farm.world.set(-6, 64, -10, 2)
  farm.world.set(-2, 64, -10, 6)
  farm.sow()
  assert.equal(farm.w.crops[plot].duration, 30)
  farm.production.advance(13.5)
  const restored = open(t, save(farm.w))
  assert.equal(restored.hit(65).id, 82)
  restored.production.advance(16.25)
  assert.equal(restored.hit(65).id, 83)
  restored.production.advance(0.25)
  assert.equal(restored.hit(65).id, 84)
})

test('a planted support cannot be mined and early harvest cancels future growth', (t) => {
  const { w, production, hit, mine, world, sow } = open(t)
  sow()
  production.advance(5)
  const before = save(w)
  assert.ok(mine(64).error)
  assert.deepEqual(w, before)
  assert.equal(mine(65).loot, 78)
  assert.equal(amount(w.pack, 77), 0)
  assert.equal(amount(w.pack, 78), 1)
  assert.equal(mine(64).loot, 2)
  world.set(-6, 65, -10, 9)
  production.advance(65)
  assert.equal(hit(65).id, 9)
  assert.deepEqual(save(w).crops, {})
})

test('a harvest with room only for wheat leaves the entire crop intact for a retry', (t) => {
  const { w, production, hit, mine, sow } = open(t)
  sow()
  production.advance(60)
  w.pack = Array.from({ length: 36 }, () => stack(2, 64))
  w.pack[0] = stack(77, 63)
  syncBelt(w)
  const before = save(w)
  assert.ok(mine(65).error)
  assert.deepEqual(w, before)
  assert.equal(hit(65).id, 84)
  w.pack[35] = null
  assert.equal(mine(65).loot, 77)
  assert.equal(amount(w.pack, 77), 64)
  assert.equal(amount(w.pack, 78), 2)
})

test('growth and smelting finish in an unloaded chunk, with output protected until collected', (t) => {
  const farm = open(t)
  const { w, world, production, mine } = farm
  farm.sow()
  world.set(-8, 65, -10, 62)
  w.pack[2] = stack(15, 8)
  w.pack[3] = stack(66)
  const iron = recipes.find((r) => r.station === 'furnace' && r.output === 67 && r.count === 8)
  assert.ok(enqueue(w, furnace, iron))
  syncBelt(w)
  production.syncFurnace(furnace)
  production.advance(6)
  assert.equal(farm.hit(65, -8).id, 85)
  assert.ok(mine(65, -8).error)

  const restored = open(t, save(w))
  assert.equal(furnaceState(restored.w, furnace).ready, 1)
  restored.world.move(100, 100, 0)
  assert.equal(restored.hit(65, -8).id, -1)
  restored.production.advance(55)
  assert.equal(restored.hit(65).id, -1)
  restored.world.move(-6, -10, 0)
  assert.equal(restored.hit(65).id, 84)
  assert.equal(restored.hit(65, -8).id, 62)
  assert.ok(restored.mine(65, -8).error)
  assert.equal(collect(restored.w, furnace), 8)
  syncBelt(restored.w)
  restored.production.syncFurnace(furnace)
  assert.equal(amount(restored.w.pack, 67), 8)
  assert.deepEqual(save(restored.w).furnaces, {})
})

test('blocked soil costs no items and the last use of a hoe clears the selected slot', (t) => {
  const { w, production, hit, world } = open(t)
  w.pack[0].wear = 59
  world.set(-6, 65, -10, 9)
  const blocked = save(w)
  assert.ok(production.use(hit(64)).error)
  assert.deepEqual(w, blocked)
  world.set(-6, 65, -10, 0)
  assert.equal(production.use(hit(64)).broken, true)
  assert.equal(w.pack[0], null)
  assert.equal(w.hotbar[0], 0)
  w.slot = 1
  world.set(-6, 65, -10, 9)
  const covered = save(w)
  assert.ok(production.use(hit(64)).error)
  assert.deepEqual(w, covered)
})

test('Lakeside Farm starts with ripe wheat, baked potatoes to the left and iron to the right', (t) => {
  const w = prepareSurvival({ ...fresh(), seed: 12345, flat: false, edits: {} }, true)
  const world = new LiteWorld(w)
  t.after(() => world.dispose())
  const production = new Production(w, world)
  const player = new Player(w.player)
  world.move(player.x, player.z, 0)
  assert.deepEqual(save(w), w)
  const hit = player.pick(world.get)
  assert.equal(hit.id, 84)
  assert.equal(takeBlock(w, world, hit).loot, 77)
  const key = '5,63,-6'
  assert.equal(w.vitals.hunger, 12)
  // The path to the left furnace must be clear when aiming from spawn.
  world.move(-2, -4, 1)
  player.look(-1.225, 0.225)
  const oven = player.pick(world.get)
  assert.deepEqual([oven.x, oven.y, oven.z, oven.id], [-2, 63, -4, 85])
  assert.equal(furnaceState(w, '-2,63,-4').ready, 1)
  assert.equal(collect(w, '-2,63,-4'), 1)
  syncBelt(w)
  assert.equal(amount(w.pack, 88), 1)
  assert.equal(world.get(2, 63, -5), 94)
  assert.equal(world.get(3, 63, -7), 98)
  assert.equal(furnaceState(w, key).ready, 1)
  production.advance(28)
  assert.equal(furnaceState(w, key).ready, 8)
  assert.equal(world.get(5, 63, -6), 62)
  assert.deepEqual(save(w), w)
})

test('one hidden carrot and potato per grass patch, even across negative coordinates', () => {
  for (const seed of [0, -1, 12345, 2026]) {
    for (const a of [-9, 0, 3])
      for (const b of [-3, 0, 9]) {
        const found = []
        for (let x = a; x < a + 3; x++)
          for (let z = b; z < b + 3; z++) {
            const id = rootAt(seed, { x, z, id: 1 })
            assert.equal(rootAt(seed, { x, z, id: 29 }), id)
            assert.equal(rootAt(seed, { x, z, id: 2 }), 0)
            if (id) found.push(id)
          }
        assert.deepEqual(found.sort(), [86, 87])
      }
  }
})

test('a root is only claimed on successful tilling and cannot be dug up again from dirt', (t) => {
  const { w, world, production } = open(t)
  const patch = []
  for (let x = -12; x < -9; x++) for (let z = -12; z < -9; z++) patch.push({ x, y: 64, z, id: 1 })
  const hit = patch.find((pos) => rootAt(w.seed, pos) === 86)
  const { x, y, z } = hit
  assert.match(production.prompt(hit, 79), /Dig up carrot/)
  w.pack = Array.from({ length: 36 }, () => stack(2, 64))
  w.pack[0] = stack(79)
  syncBelt(w)
  const before = save(w)
  assert.match(production.use(hit).error, /Make room/)
  assert.deepEqual(w, before)
  w.pack[1] = null
  assert.equal(production.use(hit).found, 86)
  assert.equal(w.pack[0].wear, 1)
  assert.equal(w.hotbar[1], 86)
  assert.equal(world.get(x, y, z), 80)
  assert.ok(production.use(hit).error)
  world.set(x, y, z, 2)
  assert.equal(production.use({ ...hit, id: 2 }).found, 0)
  assert.equal(amount(w.pack, 86), 1)
  assert.deepEqual(save(w), w)
})

for (const [seed, first, name] of [
  [86, 91, 'carrots'],
  [87, 95, 'potatoes']
]) {
  test(name + ' grow after reload and eviction, yield three and can be replanted', (t) => {
    const { w, production, hit, world } = open(t)
    world.set(-8, 64, -10, 6)
    assert.equal(production.use(hit(64)).id, 80)
    w.pack[1] = stack(seed)
    syncBelt(w)
    w.slot = 1
    assert.equal(production.prompt(hit(64), seed), 'Use · Plant ' + name)
    assert.deepEqual(production.use(hit(64)), { id: first, duration: 30 })
    assert.equal(w.hotbar[1], 0)
    assert.equal(w.crops[plot].seed, seed)
    assert.equal(hit(65).id, first)
    production.advance(10)
    assert.equal(hit(65).id, first + 1)
    assert.equal(production.prompt(hit(65), 0), 'Watered ' + name + ' · 20s')
    const farm = open(t, save(w))
    farm.production.advance(10)
    assert.equal(farm.hit(65).id, first + 2)
    farm.world.move(100, 100, 0)
    farm.production.advance(10)
    assert.equal(farm.hit(65).id, -1)
    farm.world.move(-6, -10, 0)
    assert.equal(farm.hit(65).id, first + 3)
    assert.equal(farm.production.prompt(farm.hit(65), 0), 'Use · Harvest ' + name)
    assert.ok(farm.mine(64).error)
    assert.equal(farm.mine(65).loot, seed)
    assert.equal(amount(farm.w.pack, seed), 3)
    assert.equal(farm.production.use(farm.hit(64)).id, first)
    assert.equal(farm.mine(65).loot, seed)
    farm.production.advance(60)
    assert.equal(farm.hit(65).id, 0)
    assert.equal(amount(farm.w.pack, seed), 3)
    assert.deepEqual(save(farm.w).crops, {})
  })
}
