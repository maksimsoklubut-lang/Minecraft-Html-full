import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Player } from '../src/player.js'

const ground = (x, y, z) => (y < 0 ? 1 : 0)
const run = (p, input, get = ground, ticks = 60) => {
  for (let i = 0; i < ticks; i++) p.tick(1 / 60, input, get)
}

test('picking across negative chunk boundaries, water, plants and range', () => {
  const p = new Player({ y: 1 })
  const scene = (x, y, z) => (z === -1 ? 6 : z === -3 ? 23 : 0)
  assert.deepEqual(p.pick(scene), { x: 0, y: 2, z: -3, id: 23, nx: 0, ny: 0, nz: 1 })
  assert.equal(p.pick(scene, true).id, 6)
  assert.equal(
    p.pick((x, y, z) => (z === -7 ? 1 : 0)),
    null
  )
  assert.equal(
    p.pick((x, y, z) => (z === -1 ? -1 : 1)),
    null
  )
  p.look(Math.PI / 2, 0)
  assert.deepEqual(
    p.pick((x) => (x === 1 ? 1 : 0)),
    { x: 1, y: 2, z: 0, id: 1, nx: -1, ny: 0, nz: 0 }
  )
  p.look(0, 5)
  assert.deepEqual(p.pick(ground), { x: 0, y: -1, z: 0, id: 1, nx: 0, ny: 1, nz: 0 })
  assert.deepEqual(new Player(p.snapshot()).snapshot(), p.snapshot())
})

test('landing and jumping without tunneling, even at 10 fps', () => {
  const p = new Player({ y: 100 })
  const world = (x, y, z) => (y === 1 || y === 5 ? 3 : 0)
  for (let i = 0; i < 35; i++) p.tick(0.1, {}, world)
  assert.equal(p.y, 6)
  assert.ok(p.grounded)
  p.y = 2
  for (let i = 0; i < 3; i++) p.tick(0.1, { jump: true }, world)
  assert.ok(p.y > 3 && p.y <= 3.2)
  run(p, {}, world)
  assert.equal(p.y, 2)
  assert.equal(p.overlaps(0, 1, 0), false)
  assert.equal(p.overlaps(0, 2, 0), true)
  assert.equal(p.overlaps(0, 3, 0), true)
  assert.equal(p.overlaps(0, 4, 0), false)
})

test('walls block movement, while plants can be crossed', () => {
  const p = new Player({ y: 1 })
  const world = (x, y, z) => (y <= 0 ? 3 : z === -2 ? 3 : x === 1 ? 25 : x === 2 ? -1 : 0)
  run(p, { forward: 1, right: 1 }, world)
  assert.equal(p.x, 1.7)
  assert.equal(p.z, -0.7)
  assert.equal(p.overlaps(2, 1, -1), false)
  assert.ok(p.grounded)
  run(p, { right: -1 }, world)
  assert.ok(p.x < 0)
})

test('sneaking holds an edge, normal movement walks off', () => {
  const p = new Player({ y: 2 })
  const edge = (x, y, z) => (y === 1 && x === 0 && z === 0 ? 1 : 0)
  run(p, { forward: 1, down: true }, edge)
  assert.equal(p.y, 2)
  assert.ok(p.z > -0.3 && p.z < 0)
  run(p, { forward: 1 }, edge)
  assert.equal(p.y, 0)
})

test('flight and swimming', () => {
  const p = new Player({ y: 2 })
  p.toggleFlight()
  run(p, { jump: true })
  assert.ok(p.y > 8)
  p.toggleFlight()
  const pool = (x, y, z) => (y < 1 ? 1 : y < 6 ? 6 : 0)
  const events = []
  for (let i = 0; i < 120; i++) p.tick(1 / 60, {}, pool, (e) => events.push(e))
  assert.equal(p.underwater, true)
  assert.deepEqual(events, ['splash'])
  run(p, { jump: true }, pool, 120)
  assert.ok(p.eyeY > 6)
  assert.equal(p.underwater, false)
})

test('jumping against a bank gets the player out of water', () => {
  const p = new Player({ y: 1 })
  const lake = (x, y, z) => (y < 1 || (z < 0 && y < 5) ? 1 : y < 4 ? 6 : 0)
  run(p, { forward: 1, jump: true }, lake, 120)
  assert.ok(p.y >= 5 && p.z < 0)
})

test('unloaded spawn freezes motion while waiting for the first chunk', () => {
  const p = new Player({ y: 90.75 })
  const start = p.snapshot()
  run(p, { forward: 1, jump: true }, () => -1)
  assert.deepEqual(p.snapshot(), start)
})
