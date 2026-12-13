import test from 'node:test'
import assert from 'node:assert/strict'
import { prepareStart, safeSpawn } from '../src/spawn.js'
import { generate, surface } from '../src/terrain.js'

const fresh = (seed = 12345, flat = false) => ({ seed, flat, mode: 'survival', edits: {} })
const key = (x, z) => Math.floor(x / 16) + ',' + Math.floor(z / 16)
const local = (x, y, z) => y * 256 + (z & 15) * 16 + (x & 15)

function read(record, x, y, z) {
  return (
    record.edits[key(x, z)]?.[local(x, y, z)] ??
    generate(record.seed, x >> 4, z >> 4, record.flat)[local(x, y, z)]
  )
}

test('survival starts with a clear view, nearby logs, leaves and stacked hay', () => {
  for (const [seed, flat] of [
    [12345, false],
    [-567, false],
    [0, true]
  ]) {
    const record = fresh(seed, flat)
    prepareStart(record)
    const before = structuredClone(record)
    const spawn = safeSpawn(record)
    assert.deepEqual(record, before)
    assert.equal(spawn.x, 0.5)
    assert.equal(spawn.z, 0.5)
    assert.equal(spawn.y, surface(seed, 0, 0, flat) + 1)
    assert.equal(read(record, 0, spawn.y, 0), 0)
    assert.equal(read(record, 0, spawn.y + 1, 0), 0)
    const wood = surface(seed, -2, -4, flat)
    assert.equal(read(record, -2, wood + 1, -4), 4)
    assert.equal(read(record, -2, wood + 7, -4), 5)
    const hay = surface(seed, 2, -4, flat)
    assert.equal(read(record, 2, hay + 1, -4), 44)
    assert.equal(read(record, 2, hay + 2, -4), 44)
    for (let z = -8; z < 0; z++) {
      for (let y = spawn.y; y <= spawn.y + 3; y++) {
        assert.equal(record.edits[key(0, z)]?.[local(0, y, z)], undefined)
      }
    }
  }
})

test('creative world creation leaves the generator untouched', () => {
  const record = { ...fresh(), mode: 'creative' }
  prepareStart(record)
  safeSpawn(record)
  assert.deepEqual(record.edits, {})
})

test('respawn respects saved edits, including removed ground and head obstructions', () => {
  for (const [y, id] of [
    [64, 0],
    [65, 6],
    [65, 26],
    [66, 3]
  ]) {
    const record = fresh(5, true)
    record.edits['0,0'] = { [y * 256]: id }
    const before = structuredClone(record)
    const { x, z } = safeSpawn(record)
    assert.ok(x !== 0.5 || z !== 0.5)
    assert.deepEqual(record, before)
  }
})

test('a raised platform is used before clearing any blocks in a flooded world', () => {
  const record = fresh(1, true)
  for (let x = -8; x <= 8; x++) {
    for (let z = -8; z <= 8; z++) {
      const changes = (record.edits[key(x, z)] ??= {})
      for (let y = 64; y <= 66; y++) changes[local(x, y, z)] = 6
    }
  }
  const platform = local(-3, 67, -4)
  record.edits['-1,-1'][platform] = 9
  const before = structuredClone(record)
  const { x, y, z } = safeSpawn(record)
  assert.deepEqual({ x, y, z }, { x: -2.5, y: 68, z: -3.5 })
  assert.deepEqual(record, before)

  delete record.edits['-1,-1'][platform]
  const fallback = safeSpawn(record)
  assert.equal(fallback.y, 65)
  assert.equal(read(record, 0, 64, 0), 1)
  assert.equal(read(record, 0, 65, 0), 0)
  assert.equal(read(record, 0, 66, 0), 0)
})

test('respawning in a raised wheat field preserves all crops and farmland', () => {
  const record = fresh(1, true)
  for (let x = -8; x <= 8; x++) {
    for (let z = -8; z <= 8; z++) {
      const changes = (record.edits[key(x, z)] ??= {})
      const y = x === 0 && z === 0 ? 65 : 64
      changes[local(x, y, z)] = 80
      changes[local(x, y + 1, z)] = 84
    }
  }
  const before = structuredClone(record)
  const { x, y, z } = safeSpawn(record)
  assert.equal(read(record, Math.floor(x), y, Math.floor(z)), 84)
  assert.deepEqual(record, before)
})

test('emergency respawn clears water without deleting a submerged furnace', () => {
  const record = fresh(1, true)
  for (let x = -8; x <= 8; x++) {
    for (let z = -8; z <= 8; z++) {
      const changes = (record.edits[key(x, z)] ??= {})
      for (let y = 65; y <= 68; y++) changes[local(x, y, z)] = 6
    }
  }
  record.edits['0,0'][local(0, 66, 0)] = 85
  assert.equal(safeSpawn(record).y, 67)
  assert.equal(read(record, 0, 66, 0), 85)
  assert.equal(read(record, 0, 67, 0), 0)
  assert.equal(read(record, 0, 68, 0), 0)
})
