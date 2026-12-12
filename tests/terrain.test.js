import test from 'node:test'
import assert from 'node:assert/strict'
import { generate, SEA, surface } from '../src/terrain.js'

test('chunks are seeded, independent and deterministic, including negative positions', () => {
  const a = generate(37, -67, 82)
  assert.ok(a instanceof Uint8Array)
  assert.equal(a.length, 16 * 16 * 256)
  const b = generate(1, -67, 82)
  const c = generate(37, -67, 82)
  assert.notDeepEqual(a, b)
  assert.deepEqual(a, c)
  a.fill(0)
  assert.equal(c[0], 18)
})

test('spawn has dry, solid ground and space for the player', () => {
  for (const seed of [0, 1, -1, 12345, 2147483647, -2147483648, 4294967295]) {
    const y = surface(seed, 0, 0)
    const data = generate(seed, 0, 0)
    assert.ok(y > SEA)
    assert.equal(data[y * 256], 1)
    assert.equal(data[(y + 1) * 256], 0)
    assert.equal(data[(y + 2) * 256], 0)
  }
})

test('flat worlds have uniform layers with no vegetation', () => {
  const y = surface(324, -628, 432, true)
  const data = generate(324, -40, 27, true)
  assert.ok(data.subarray(0, 256).every((id) => id === 18))
  assert.ok(data.subarray(y * 256, (y + 1) * 256).every((id) => id === 1))
  assert.ok(data.subarray((y + 1) * 256).every((id) => id === 0))
})

test('tree crowns extend across chunk edges, even when generated first', () => {
  const west = generate(12345, -4, -3)
  const east = generate(12345, -3, -3)
  const i = surface(12345, -48, -43) * 256 + 16 * 5
  assert.equal(east[i + 256], 4)
  assert.equal(west[i + 15 + 4 * 256], 4)
  assert.equal(west[i + 15 + 5 * 256], 5)
})

test('valley has mountain snow, water, trees, underground caverns and minerals', () => {
  const found = new Set()
  let caves = 0
  for (let cz = -5; cz <= 0; cz++) {
    const data = generate(12345, 0, cz)
    for (let i = 0; i < 256; i++) {
      const y = surface(12345, i % 16, cz * 16 + (i >> 4))
      assert.equal(data[i], 18)
      assert.ok(data[i + y * 256] !== 0 && data[i + y * 256] !== 6)
      if (y < SEA) {
        const x = i % 16,
          z = cz * 16 + (i >> 4)
        const foundation = x >= 11 && x <= 19 && z >= -26 && z <= -18
        const pier = x === 8 && [-22, -19, -16].includes(z)
        assert.equal(data[i + SEA * 256], foundation ? 8 : pier ? 4 : 6)
      }
      for (let j = 1; j < y; j++) if (data[i + j * 256] === 0) caves++
    }
    for (const id of data) found.add(id)
  }
  assert.ok(caves > 0)
  for (const id of [1, 6, 7, 14, 15, 16, 17, 19, 29]) assert.ok(found.has(id), 'Expected block ' + id)
})
