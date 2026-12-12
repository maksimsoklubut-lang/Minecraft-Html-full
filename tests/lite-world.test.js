import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { LiteWorld } from '../src/lite-world.js'
import { Player } from '../src/player.js'

async function loaded(world) {
  for (let i = 0; i < 100 && world.progress() < 1; i++) await wait(5)
  assert.equal(world.progress(), 1)
}

test('software rendering grid follows chunk boundaries and bounds lookups', async (t) => {
  const world = new LiteWorld({ seed: 8, flat: true, edits: {} })
  t.after(() => world.dispose())
  const { get, grid } = world
  assert.equal(world.progress(), 0)
  world.move(-0.2, 20.25, 16, 65)
  assert.equal(world.progress(0), 1)
  await loaded(world)
  assert.equal(world.chunks.size, 25)
  assert.equal(world.x, -1)
  assert.equal(world.z, 1)
  for (const c of world.chunks.values()) {
    const data = grid[c.cx + 3 + (c.cz + 1) * 5]
    assert.equal(data, c.data)
    assert.equal(data.length, 65536)
    assert.equal(get(c.cx * 16, 64, c.cz * 16), 1)
  }
  assert.equal(get(32, 60, 16), -1)
  assert.equal(get(-49, 60, 16), -1)
  assert.equal(get(0, -1, 0), 18)
  assert.equal(get(0, 256, 0), 0)
  const center = grid[12]
  world.move(1, 18, 2)
  assert.equal(grid[11], center)
  const player = new Player({ x: 1, y: 65, z: 18 })
  player.tick(0.03, {}, get)
  assert.ok(player.grounded)
})

test('edits persist through eviction and async generation is cancelled on disposal', async () => {
  const record = { seed: 12345, flat: false, edits: { '-1,-1': { 65535: 9 } } }
  const world = new LiteWorld(record)
  world.move(-1, -1, 2)
  assert.equal(world.get(-1, 255, -1), 9)
  assert.ok(world.set(-1, 255, -1, 0))
  assert.equal(record.edits['-1,-1'][65535], 0)
  assert.equal(world.set(-1, 255, -1, 0), false)
  assert.equal(world.set(-1, 256, -1, 3), false)
  assert.equal(world.set(500, 33, 99, 3), false)
  assert.ok(world.set(-1, 245, -1, 11))
  world.move(500, 99, 2)
  assert.equal(world.get(-1, 245, -1), -1)
  world.move(-1, -1, 2)
  await loaded(world)
  assert.equal(world.get(-1, 245, -1), 11)
  assert.equal(world.get(-1, 255, -1), 0)
  world.move(700, -250, 2)
  world.dispose()
  await wait(10)
  assert.ok(world.grid.every((a) => a === null))
  assert.equal(world.chunks.size, 0)
})

test('the software sky cutoff follows high builds across edits and chunk eviction', async (t) => {
  const w = new LiteWorld({ seed: 0, flat: true, edits: {} })
  t.after(() => w.dispose())
  w.move(0.5, 0.5, 1)
  await loaded(w)
  assert.equal(w.ceiling, 64)
  w.set(-3, 170, 0, 9)
  w.set(3, 255, 1, 1)
  w.set(5, 255, 1, 1)
  assert.equal(w.ceiling, 255)
  w.set(5, 255, 1, 0)
  assert.equal(w.ceiling, 255)
  w.set(3, 255, 1, 0)
  assert.equal(w.ceiling, 170)
  w.move(16, 0.5, 1)
  await loaded(w)
  assert.equal(w.ceiling, 64)
  w.move(0.5, 0.5, 1)
  await loaded(w)
  assert.equal(w.ceiling, 170)
})
