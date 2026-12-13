import test from 'node:test'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { amount } from '../src/items.js'
import { LiteWorld } from '../src/lite-world.js'
import { bearing, DROP_LIMIT, GroundItems, PACK_LIMIT } from '../src/loot.js'
import { Player } from '../src/player.js'
import { validateWorld } from '../src/saves.js'
import { prepareSurvival, syncBelt, takeBlock } from '../src/survival.js'

const stack = (id, count = 1, wear = 0) => ({ id, count, wear })
const save = (w) => validateWorld(JSON.parse(JSON.stringify(w)))

// Use a real Superflat chunk. Radius zero lets the tests evict it synchronously.
function open(t, record) {
  const w =
    record ??
    prepareSurvival({
      id: 'loot',
      name: 'Meadow',
      seed: -77,
      updated: 1,
      flat: true,
      slot: 8,
      time: 0.1,
      hotbar: [],
      edits: {},
      player: new Player({ x: 8.5, y: 65, z: 8.5 }).snapshot()
    })
  const player = new Player(w.player)
  const world = new LiteWorld(w)
  t.after(() => world.dispose())
  world.move(player.x, player.z, 0)
  const loot = new GroundItems(w, world)
  function tick(frames = 1) {
    const events = []
    for (let i = 0; i < frames; i++) {
      const result = loot.update(0.05, player)
      if (result) events.push(result)
    }
    return events
  }
  return { w, world, player, loot, tick }
}

test('a tossed item lands ahead and can be picked up once the player approaches', (t) => {
  const { w, player, loot, tick } = open(t)
  assert.ok(loot.toss(player, 0))
  assert.equal(loot.toss(player, 8), null)
  assert.deepEqual(w.pack[8], stack(65, 2))
  assert.equal(w.hotbar[8], 65)
  assert.deepEqual(tick(32), [])
  const [apple] = w.drops
  assert.ok(apple.z < player.z - 1.45)
  assert.equal(apple.x, player.x)
  assert.equal(apple.y, 65)
  assert.equal(apple.delay, 0)
  player.z = apple.z
  const events = tick(8)
  assert.equal(events.length, 1)
  assert.equal(events[0].received, 1)
  assert.equal(events[0].kind, 65)
  assert.equal(amount(w.pack, 65), 3)
  assert.deepEqual(w.drops, [])
  assert.deepEqual(loot.visible, [])
})

test('a whole stack thrown against a wall waits before pickup even across a reload', (t) => {
  const { w, world, player, loot, tick } = open(t)
  world.set(8, 65, 7, 3)
  world.set(8, 66, 7, 3)
  assert.equal(loot.toss(player, 8, true), null)
  assert.equal(w.pack[8], null)
  assert.equal(w.hotbar[8], 0)
  tick(6)
  assert.equal(w.drops[0].count, 3)
  assert.ok(w.drops[0].z >= 8)
  const next = open(t, save(w))
  assert.deepEqual(next.tick(7), [])
  assert.equal(next.w.drops[0].y, 65)
  assert.equal(next.tick(20)[0].received, 3)
  assert.equal(amount(next.w.pack, 65), 3)
  assert.equal(next.w.hotbar[0], 65)
})

test('a wall blocks focus and collection even inside the pickup radius', (t) => {
  const { w, world, player, loot, tick } = open(t)
  player.z = 8.35
  player.pitch = Math.atan2(65.3 - player.eyeY, 1.4)
  world.set(8, 65, 7, 3)
  world.set(8, 66, 7, 3)
  loot.leave(stack(67), 8.5, 65, 6.95)
  assert.deepEqual(tick(5), [])
  assert.equal(loot.focus, null)
  world.set(8, 66, 7, 0)
  world.set(8, 65, 7, 25)
  player.z = 9.5
  player.pitch = Math.atan2(65.3 - player.eyeY, 2.55)
  tick()
  assert.equal(loot.focus, w.drops[0])
  player.z = 8.35
  assert.equal(tick(6)[0].received, 1)
  assert.equal(loot.focus, null)
})

test('drops rise above placed blocks, fall when support is removed and float on water', (t) => {
  const { w, world, loot, tick } = open(t)
  loot.leave(stack(9), 4.5, 65, 6.5)
  world.set(4, 65, 6, 3)
  tick(6)
  assert.equal(w.drops[0].y, 66)
  world.set(4, 65, 6, 0)
  tick(16)
  assert.equal(w.drops[0].y, 65)
  world.set(4, 65, 6, 6)
  world.set(4, 66, 6, 6)
  tick(40)
  assert.ok(w.drops[0].y > 66.9 && w.drops[0].y <= 67)
})

test('picking up overlapping loose stacks in one frame never discards later items', (t) => {
  const { w, loot, tick } = open(t)
  for (const n of [2, 3, 7]) loot.leave(stack(9, n), 8.5, 65, 8.5)
  assert.equal(tick()[0].received, 12)
  assert.equal(amount(w.pack, 9), 12)
  assert.deepEqual(w.drops, [])
})

test('merging resting stacks respects the stack limit, cell boundary and individual tool wear', (t) => {
  const { w, loot, tick } = open(t)
  for (const n of [34, 48, 13]) loot.leave(stack(9, n), 4.5, 65, 6.5)
  loot.leave(stack(9, 3), 5.5, 65, 6.5)
  for (const wear of [8, 29]) loot.leave(stack(79, 1, wear), 4.5, 65, 6.5)
  tick(10)
  assert.deepEqual(
    w.drops
      .filter((d) => d.id === 9)
      .map((d) => d.count)
      .sort((a, b) => a - b),
    [3, 31, 64]
  )
  assert.deepEqual(
    w.drops.filter((d) => d.id === 79).map((d) => d.wear),
    [8, 29]
  )
  assert.deepEqual(save(w), w)
})

test('a partial pickup leaves the exact remainder for another visit without repeated warnings', (t) => {
  const { w, loot, tick } = open(t)
  w.pack = Array.from({ length: 36 }, () => stack(9, 64))
  w.pack[5] = stack(67, 63)
  syncBelt(w)
  loot.leave(stack(67, 9), 8.5, 65, 8.5)
  const events = tick(12)
  assert.equal(events.length, 1)
  assert.ok(events[0].full)
  assert.equal(events[0].received, 1)
  assert.equal(w.drops[0].count, 8)
  assert.equal(w.pack[5].count, 64)
  const next = open(t, save(w))
  next.w.pack[0] = null
  syncBelt(next.w)
  assert.equal(next.tick()[0].received, 8)
  assert.deepEqual(next.w.drops, [])
  assert.equal(amount(next.w.pack, 67), 72)
})

test('old saves keep inventory by default and an opted-in recovery pack survives export once', (t) => {
  const legacy = save(open(t).w)
  delete legacy.keepInventory
  delete legacy.drops
  delete legacy.lostPacks
  const { w, loot, player } = open(t, save(legacy))
  w.pack[19] = stack(72, 1, 228)
  const before = save(w)
  assert.equal(loot.onDeath(player), null)
  assert.deepEqual(w, before)
  w.keepInventory = false
  const bag = loot.onDeath(player)
  assert.deepEqual(bag.items, [stack(65, 3), stack(72, 1, 228)])
  assert.ok(w.pack.every((item) => item === null))
  assert.deepEqual(w.hotbar, Array(9).fill(0))
  assert.equal(loot.onDeath(player), null)
  assert.equal(w.lostPacks.length, 1)
  const next = open(t, save(w))
  const [event] = next.tick(5)
  assert.ok(event.recovered)
  assert.equal(event.received, 4)
  assert.deepEqual(next.w.pack.slice(0, 2), [stack(65, 3), stack(72, 1, 228)])
  assert.deepEqual(next.w.lostPacks, [])
  assert.equal(next.loot.nearest, null)
  assert.deepEqual(save(next.w), next.w)
})

test('a recovery pack takes priority over loose items and retains its uncollected tools', (t) => {
  const { w, loot, player, tick } = open(t)
  w.keepInventory = false
  w.pack[9] = stack(71, 1, 88)
  loot.onDeath(player)
  loot.leave(stack(69), player.x, player.y, player.z)
  w.pack = Array.from({ length: 36 }, () => stack(2, 64))
  w.pack[1] = null
  syncBelt(w)
  const [first] = tick()
  assert.ok(first.recovered && first.full)
  assert.deepEqual(w.pack[1], stack(65, 3))
  assert.equal(w.drops.length, 1)
  assert.deepEqual(w.lostPacks[0].items, [stack(71, 1, 88)])
  w.pack[2] = null
  syncBelt(w)
  tick(5)
  assert.deepEqual(w.pack[2], stack(71, 1, 88))
  assert.equal(w.lostPacks.length, 0)
  assert.equal(w.drops.length, 1)
})

test('limits refuse new loot without removing held items or overwriting older packs', (t) => {
  const { w, loot, player } = open(t)
  w.keepInventory = false
  for (let i = 0; i < PACK_LIMIT; i++) {
    w.pack[0] = stack(70, 1, i)
    assert.ok(loot.onDeath(player))
  }
  for (let i = 0; i < DROP_LIMIT; i++) assert.ok(loot.leave(stack(2), 4, 65, 4))
  w.pack[0] = stack(67, 9)
  syncBelt(w)
  const before = save(w)
  assert.equal(loot.room(), false)
  assert.equal(loot.leave(stack(67), 4, 65, 4), false)
  assert.ok(loot.toss(player, 0))
  assert.equal(loot.onDeath(player), null)
  assert.deepEqual(w, before)
})

test('distant items survive unloaded negative chunks and a recovery pack still provides a bearing', (t) => {
  const { w, loot, world, player, tick } = open(t)
  const location = { x: -43.5, y: 65, z: -8.5 }
  w.keepInventory = false
  const bag = loot.onDeath(location)
  loot.leave(stack(68, 4), location.x, 69, location.z)
  assert.equal(world.get(-44, 65, -9), -1)
  const before = save(w)
  tick(40)
  assert.deepEqual(w, before)
  assert.equal(loot.nearest, bag)
  assert.deepEqual(loot.visible, [])
  Object.assign(player, location)
  world.move(player.x, player.z, 0)
  tick(30)
  assert.equal(amount(w.pack, 68), 4)
  assert.equal(amount(w.pack, 65), 3)
  assert.deepEqual(w.drops, [])
  assert.deepEqual(w.lostPacks, [])
})

test('compass uses player yaw, signed height and three-dimensional distance', () => {
  const player = { x: 2, y: 65, z: 3, yaw: 0 }
  assert.deepEqual(bearing(player, { x: 2, y: 69, z: 0 }), { angle: 0, height: 4, distance: 5 })
  assert.equal(bearing(player, { x: 3, y: 65, z: 3 }).angle, 90)
  assert.equal(bearing(player, { x: 1, y: 65, z: 3 }).angle, -90)
  const back = { x: 2, y: 62, z: 9 }
  assert.equal(Math.abs(bearing(player, back).angle), 180)
  player.yaw = Math.PI / 2
  assert.deepEqual(bearing(player, back), { angle: -90, height: -3, distance: 7 })
})

test('harvesting with a full pack reserves space for both drops before touching the crop', (t) => {
  const { w, world, loot, player, tick } = open(t)
  world.set(8, 64, 5, 80)
  world.set(8, 65, 5, 84)
  w.clock = 60
  w.crops['8,65,5'] = { planted: 0, duration: 60 }
  w.pack = Array.from({ length: 36 }, () => stack(2, 64))
  syncBelt(w)
  for (let i = 0; i < DROP_LIMIT - 1; i++) loot.leave(stack(9, 64), 4.5, 65, 4.5)
  const harvest = () => takeBlock(w, world, { x: 8, y: 65, z: 5, id: 84 }, Math.random, loot)
  const before = save(w)
  assert.ok(harvest().error)
  assert.equal(world.get(8, 65, 5), 84)
  assert.deepEqual(w, before)
  w.drops.pop()
  assert.ok(harvest().dropped)
  assert.equal(world.get(8, 65, 5), 0)
  assert.equal(w.crops['8,65,5'], undefined)
  assert.equal(w.drops.length, DROP_LIMIT)
  w.pack[0] = w.pack[1] = null
  syncBelt(w)
  player.z = 5.5
  tick(5)
  assert.equal(amount(w.pack, 77), 1)
  assert.equal(amount(w.pack, 78), 2)
  assert.deepEqual(save(w), w)
})

test('the rendering limit keeps nearby items visible and preserves all distant stacks', (t) => {
  const { w, loot, tick } = open(t)
  loot.leave(stack(67), 8.5, 65, 6.5)
  for (let i = 1; i < DROP_LIMIT; i++) loot.leave(stack(9, 64), 3.5, 65, 3.5)
  tick()
  assert.equal(loot.visible.length, 96)
  assert.ok(loot.visible.includes(w.drops[0]))
  assert.equal(w.drops.length, DROP_LIMIT)
  assert.equal(amount(w.drops, 9), 64 * (DROP_LIMIT - 1))
})

test('the compass immediately retargets the next pack after a recovery', (t) => {
  const { w, player, loot, tick } = open(t)
  w.keepInventory = false
  const near = loot.onDeath({ x: 8.5, y: 65, z: 4.5 })
  w.pack[0] = stack(72, 1, 7)
  const far = loot.onDeath({ x: 12.5, y: 65, z: 14.5 })
  tick()
  assert.equal(loot.nearest, near)
  player.z = 4.5
  tick(3)
  assert.equal(loot.nearest, far)
  assert.deepEqual(w.lostPacks, [far])
})

test('the example trail can be imported, walked and saved with the recovered tools', (t) => {
  const file = new URL('../examples/Lakeside-Trail.mossvale.json', import.meta.url)
  const data = validateWorld(JSON.parse(readFileSync(file, 'utf8')))
  const { w, player, tick, loot, world } = open(t, data)
  assert.equal(w.keepInventory, false)
  assert.equal(w.drops.length, 3)
  assert.equal(w.lostPacks.length, 1)
  tick(3)
  assert.ok(loot.focus?.items)
  for (let i = 0; i < 24; i++) {
    player.tick(0.05, { forward: 1 }, world.get)
    tick()
  }
  assert.equal(w.drops.length, 0)
  assert.equal(w.lostPacks.length, 0)
  assert.equal(amount(w.pack, 65), 3)
  assert.equal(amount(w.pack, 67), 1)
  assert.equal(amount(w.pack, 69), 1)
  assert.equal(w.pack.find((s) => s?.id === 72).wear, 7)
  assert.deepEqual(save(w), w)
})
