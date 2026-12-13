import test from 'node:test'
import assert from 'node:assert/strict'
import { Vitals, newVitals, nutrition } from '../src/vitals.js'
import { Player } from '../src/player.js'

const floor = (x, y) => (y < 1 ? 1 : 0)
const still = new Player({ y: 1 })

function run(vitals, seconds, player = still, input = {}, fps = 60) {
  let cause = null
  for (let i = 0; i < seconds * fps && !cause; i++) {
    cause = vitals.update(1 / fps, player, input)
  }
  return cause
}

test('food restores hunger, rejects invalid items, and is capped at full', () => {
  const state = newVitals()
  assert.deepEqual(state, { health: 20, hunger: 20, air: 10 })
  const v = new Vitals(state)
  assert.equal(v.eat(65), false)
  state.hunger = 12
  assert.equal(v.eat(66), false)
  assert.equal(v.eat(65), true)
  assert.equal(state.hunger, 16)
  assert.equal(v.eat(76), true)
  assert.equal(state.hunger, 20)
  v.activity()
  assert.ok(state.hunger < 20)
})

test('nutrition matches actual hunger restored by vegetables and cooked food', () => {
  for (const [id, points] of [
    [86, 3],
    [87, 1],
    [88, 5],
    [90, 8]
  ]) {
    const state = { ...newVitals(), hunger: 0 }
    const v = new Vitals(state)
    assert.equal(nutrition(id), points)
    assert.ok(v.eat(id))
    assert.equal(state.hunger, points)
    state.hunger = 19.5
    assert.ok(v.eat(id))
    assert.equal(state.hunger, 20)
    assert.equal(v.eat(id), false)
  }
  const state = { ...newVitals(), hunger: 4 }
  const v = new Vitals(state)
  for (const id of [89, 91, 94, '90', null]) {
    assert.equal(nutrition(id), 0)
    assert.equal(v.eat(id), false)
  }
  assert.equal(state.hunger, 4)
})

test('normal jumps are safe, sprinting and repeated jumps expend food', () => {
  const rest = newVitals(),
    sprint = newVitals(),
    jumping = newVitals()
  run(new Vitals(rest), 10, still, { sprint: true })
  run(new Vitals(sprint), 10, { ...still, vx: 6 }, { sprint: true })
  const v = new Vitals(jumping)
  const p = new Player({ y: 1 })
  const input = { jump: true }
  for (let i = 0; i < 600; i++) {
    p.tick(1 / 60, input, floor)
    v.update(1 / 60, p, input)
  }
  assert.equal(jumping.health, 20)
  assert.ok(jumping.hunger < rest.hunger && sprint.hunger < rest.hunger)
  assert.ok(jumping.hunger > 17)
  assert.ok(rest.hunger < 20)
})

test('falls resolve once on landing, including held jump and restored falls', () => {
  for (const jump of [false, true]) {
    const p = new Player({ y: 10 })
    const state = newVitals()
    const v = new Vitals(state)
    for (let i = 0; i < 20; i++) {
      p.tick(0.1, { jump }, floor)
      v.update(0.1, p, { jump })
    }
    assert.equal(state.health, 14)
  }
  const state = newVitals()
  const v = new Vitals(state)
  v.peakY = 30
  assert.equal(v.update(0.02, { y: 1, grounded: true }, {}), 'You fell too far.')
  assert.equal(state.health, 0)
})

test('water cancels a fall, air recovers and drowning is independent of frame rate', () => {
  for (const fps of [10, 30, 60]) {
    const state = newVitals()
    const v = new Vitals(state)
    const pool = { ...still, underwater: true, wet: true, grounded: true }
    v.peakY = 30
    assert.equal(run(v, 10, pool, {}, fps), null)
    assert.equal(state.health, 20)
    assert.ok(state.air < 1e-8)
    run(v, 3, still, {}, fps)
    assert.equal(state.air, 10)
    run(v, 11, pool, {}, fps)
    assert.equal(state.health, 18)
    assert.equal(run(v, 9, pool, {}, fps), 'You ran out of air.')
    assert.equal(state.health, 0)
  }
})

test('recovery requires food, starvation stops after eating', () => {
  const state = { health: 2, hunger: 0, air: 10 }
  const v = new Vitals(state)
  run(v, 5)
  assert.equal(state.health, 1)
  v.eat(65)
  run(v, 6)
  assert.equal(state.health, 1)
  for (let i = 0; i < 3; i++) v.eat(76)
  run(v, 8)
  assert.equal(state.health, 3)
  state.hunger = 0
  assert.equal(run(v, 15), 'You starved.')
  assert.equal(state.health, 0)
})
