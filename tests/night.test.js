import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { LiteWorld } from '../src/lite-world.js'
import { Night, nightTime } from '../src/night.js'
import { Player } from '../src/player.js'
import { safeSpawn } from '../src/spawn.js'
import { prepareSurvival } from '../src/survival.js'
import { Vitals } from '../src/vitals.js'

// Use the game's collision grid, starter trees and light index. Only the
// simulation clock is controlled, so no combat assertion depends on real time.
async function encounter(t, flat = true) {
  const record = prepareSurvival({ seed: 12345, flat, time: 0.7, edits: {}, hotbar: Array(9).fill(0) })
  const world = new LiteWorld(record)
  t.after(() => world.dispose())
  const player = new Player(safeSpawn(record))
  world.move(player.x, player.z, 1)
  for (let i = 0; i < 100 && world.progress() < 1; i++) await wait(5)
  assert.equal(world.progress(), 1)
  const vitals = new Vitals(record.vitals)
  const night = new Night(record, world)
  function run(seconds, enabled = true) {
    for (let i = 0; i < Math.round(20 * seconds); i++) night.update(0.05, player, vitals, enabled)
  }
  function windUp() {
    for (let i = 0; i < 280; i++) {
      run(0.05)
      if (night.mobs[0]?.attack > 0) return night.mobs[0]
    }
    assert.fail('Expected a Duskling to reach the player and start an attack within 14 seconds')
  }
  return { record, world, player, night, run, windUp }
}

test('Superflat gives four seconds of grace, then a Duskling approaches from straight ahead', async (t) => {
  const { record, player, night, run, windUp } = await encounter(t)
  run(3.95)
  assert.equal(night.mobs.length, 0)
  run(0.1)
  assert.equal(night.mobs.length, 1)
  const mob = night.mobs[0]
  assert.equal(mob.x, player.x)
  assert.equal(mob.y, player.y)
  assert.ok(Math.abs(player.z - mob.z - 10) < 0.2)
  assert.equal(night.target(player), null)
  assert.equal(windUp(), mob)
  run(0.2)
  assert.equal(record.vitals.health, 20)
  run(0.1)
  assert.equal(record.vitals.health, 18)
  run(1.7)
  assert.equal(record.vitals.health, 18)
  run(0.4)
  assert.equal(record.vitals.health, 16)
})

test('turning away hides the target and a wall placed during windup blocks the incoming hit', async (t) => {
  const { record, world, player, night, run, windUp } = await encounter(t)
  const mob = windUp()
  assert.equal(night.target(player), mob)
  player.yaw = Math.PI
  assert.equal(night.target(player), null)
  player.yaw = 0
  assert.equal(night.target(player), mob)
  assert.ok(world.set(0, 65, -1, 3))
  assert.ok(world.set(0, 66, -1, 3))
  assert.equal(night.target(player), null)
  run(0.3)
  assert.equal(night.mobs[0], mob)
  assert.equal(record.vitals.health, 20)
})

test('three spaced hits interrupt an attack and award exactly one Glowstone on the hotbar', async (t) => {
  const { record, player, night, run, windUp } = await encounter(t)
  const mob = windUp()
  for (const hp of [2, 1]) {
    assert.equal(night.strike(night.target(player)), 'hit')
    run(0.3)
    assert.equal(night.strike(mob), null)
    assert.equal(mob.hp, hp)
    run(0.1)
  }
  assert.equal(night.strike(night.target(player)), 'glowstone')
  assert.equal(night.mobs.length, 0)
  run(0.5)
  assert.equal(night.strike(mob), null)
  assert.deepEqual(record.pack[0], { id: 43, count: 1, wear: 0 })
  assert.equal(record.hotbar[0], 43)
  assert.equal(record.vitals.health, 20)
})

test('a lamp shelters the player and placing Glowstone banishes a nearby attacker', async (t) => {
  const { record, world, night, run, windUp } = await encounter(t)
  world.set(0, 65, 5, 32)
  run(10)
  assert.ok(night.safe)
  assert.equal(night.mobs.length, 0)
  world.set(0, 65, 5, 0)
  world.set(0, 65, 7, 32)
  windUp()
  assert.equal(night.safe, false)
  world.set(-1, 65, 0, 43)
  run(0.5)
  assert.ok(night.safe)
  assert.equal(night.mobs.length, 0)
  assert.equal(record.vitals.health, 20)
})

test('daylight and disabled encounters clear attackers and prevent further spawns', async (t) => {
  const { record, night, run, windUp } = await encounter(t)
  assert.equal(nightTime(0.549), false)
  assert.equal(nightTime(0.55), true)
  assert.equal(nightTime(0.959), true)
  assert.equal(nightTime(0.96), false)
  windUp()
  run(12, false)
  assert.equal(night.mobs.length, 0)
  run(3)
  assert.equal(night.mobs.length, 0)
  windUp()
  record.time = 0.96
  run(0.3)
  assert.equal(night.mobs.length, 0)
  record.time = 0.25
  run(30)
  assert.equal(night.mobs.length, 0)
  assert.equal(record.vitals.health, 20)
})

test('the first encounter can reach the player on the natural lakeside seed', async (t) => {
  const { record, player, run, windUp } = await encounter(t, false)
  const mob = windUp()
  assert.ok(Math.abs(mob.y - player.y) <= 1)
  run(0.3)
  assert.equal(record.vitals.health, 18)
})

test('a full backpack survives a win and a player can leave a threat behind', async (t) => {
  const { record, player, night, run, windUp } = await encounter(t)
  const mob = windUp()
  const pack = (record.pack = Array.from({ length: 36 }, () => ({ id: 9, count: 64, wear: 0 })))
  const before = structuredClone(pack)
  for (let i = 0; i < 2; i++) {
    night.strike(mob)
    run(0.5)
  }
  assert.equal(night.strike(mob), 'full')
  assert.deepEqual(pack, before)
  run(27)
  assert.ok(night.mobs.length)
  player.x += 50
  run(0.1)
  assert.equal(night.mobs.length, 0)
})

test('creative mode never spawns attackers even when night creatures are enabled', async (t) => {
  const { record, night, run } = await encounter(t)
  record.mode = 'creative'
  run(40)
  assert.equal(night.active, false)
  assert.equal(night.mobs.length, 0)
})
