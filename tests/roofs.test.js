import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { Scene } from '../vendor/three.js'
import { LiteWorld } from '../src/lite-world.js'
import { World } from '../src/world.js'
import { roofAt } from '../src/roofs.js'

async function load(world, x, z, radius = 0) {
  world.move(x, z, radius)
  for (let i = 0; i < 200 && world.progress() < 1; i++) await wait(5)
  assert.equal(world.progress(), 1)
}

test('empty columns and pending chunks stay distinct, and repeated rain queries reuse the scan', () => {
  const c = {}
  const chunks = new Map([['0,0', c]])
  assert.equal(roofAt(chunks, 0, 0), Infinity)
  assert.equal(c.roofs, undefined)
  let reads = 0
  c.data = new Proxy(
    {},
    {
      get() {
        reads++
        return 0
      }
    }
  )
  assert.equal(roofAt(chunks, 0, 0), 0)
  assert.equal(reads, 256)
  for (let i = 0; i < 300; i++) assert.equal(roofAt(chunks, 0, 0), 0)
  assert.equal(reads, 256)
})

for (const Renderer of [World, LiteWorld]) {
  function create(t) {
    const record = { seed: 35, flat: true, edits: { '-1,-1': { 65535: 10 } } }
    const world =
      Renderer === World
        ? new World(new Scene(), null, record, assert.fail)
        : new LiteWorld(record, assert.fail)
    t.after(() => world.dispose())
    return world
  }

  test(
    Renderer.name + ' roofs follow edited blocks and ignore plants above or below the roof',
    async (t) => {
      const w = create(t)
      const { roof } = w
      await load(w, -1, -1)
      assert.ok(w.set(-1, 200, -1, 5))
      assert.equal(w.chunks.get('-1,-1').roofs, undefined)
      assert.equal(roof(-1, -1), 256)
      assert.equal(roof(-16, -16), 65)
      assert.ok(w.set(-1, 255, -1, 0))
      assert.equal(roof(-1, -1), 201)
      assert.ok(w.set(-1, 200, -1, 23))
      assert.equal(roof(-1, -1), 65)
      for (const id of [25, 30, 81, 84, 91, 98]) {
        assert.ok(w.set(-1, 65, -1, id))
        assert.equal(roof(-1, -1), 65)
      }
      for (const id of [5, 6, 10, 20, 22]) {
        assert.ok(w.set(-1, 255, -1, id))
        assert.equal(roof(-1, -1), 256)
        assert.ok(w.set(-1, 255, -1, 0))
        assert.equal(roof(-1, -1), 65)
      }
      w.set(-1, 90, -1, 8)
      w.set(-1, 120, -1, 9)
      w.set(-1, 90, -1, 0)
      assert.equal(roof(-1, -1), 121)
      assert.equal(roof(-16, -16), 65)
    }
  )

  test(
    Renderer.name + ' roof lookups respect chunk boundaries, eviction, reload and disposal',
    async (t) => {
      const w = create(t)
      await load(w, -1, -1, 1)
      const size = w.chunks.size
      assert.equal(w.roof(-200, 150), Infinity)
      assert.equal(w.chunks.size, size)
      assert.equal(w.roof(-1, -1), 256)
      assert.equal(w.roof(0, -1), 65)
      assert.equal(w.roof(-17, -1), 65)
      w.set(-1, 255, -1, 0)
      w.set(-1, 85, -1, 10)
      w.set(0, 86, -1, 6)
      assert.equal(w.roof(-1, -1), 86)
      assert.equal(w.roof(0, -1), 87)
      await load(w, 200, 200)
      assert.equal(w.roof(-1, -1), Infinity)
      assert.equal(w.roof(0, -1), Infinity)
      await load(w, -1, -1)
      assert.equal(w.roof(-1, -1), 86)
      w.dispose()
      assert.equal(w.roof(-1, -1), Infinity)
    }
  )
}
