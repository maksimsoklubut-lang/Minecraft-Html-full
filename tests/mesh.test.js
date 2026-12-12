import test from 'node:test'
import assert from 'node:assert/strict'
import { mesh, partitionDeep } from '../src/mesh.js'

const chunk = () => new Uint8Array(16 * 16 * 256)
const at = (x, y, z) => x + 16 * z + 256 * y

test('flat terrain collapses to a single repeating top quad', () => {
  const data = chunk()
  data.fill(3, 0, 64 * 256)
  const { solid, water } = mesh(data)
  assert.equal(water.index.length, 0)
  assert.equal(solid.index.length, 6)
  assert.deepEqual([...solid.position], [0, 64, 16, 16, 64, 16, 16, 64, 0, 0, 64, 0])
  assert.equal(solid.uv[2] - solid.uv[0], 16)
  assert.equal(solid.uv[5] - solid.uv[1], 16)
})

test('faces are removed on occupied chunk borders and restored after editing', () => {
  const data = chunk(),
    neighbor = chunk()
  data[at(0, 7, 8)] = 9
  const before = mesh(data, neighbor).solid
  assert.equal(before.index.length, 36)
  neighbor[at(15, 7, 8)] = 3
  assert.equal(mesh(data, neighbor).solid.index.length, 30)
  neighbor[at(15, 7, 8)] = 0
  assert.deepEqual(mesh(data, neighbor).solid, before)
})

test('water has a lowered surface and leaves the solid floor visible', () => {
  const data = chunk()
  data.fill(3, 0, 256)
  data.fill(6, 256, 512)
  const { solid, water } = mesh(data)
  assert.equal(solid.index.length, 6)
  assert.equal(water.index.length, 6)
  assert.equal(water.position[1], 1.875)
})

test('glass hides shared faces and foliage has two double-sided billboards', () => {
  const data = chunk()
  data[at(5, 7, 8)] = 10
  data[at(6, 7, 8)] = 10
  const glass = mesh(data).solid
  assert.equal(glass.index.length, 36)
  data[at(3, 6, 6)] = 23
  assert.equal(mesh(data).solid.index.length, glass.index.length + 24)
})

test('world ceiling surfaces stay finite and all triangles point outward', () => {
  const data = chunk()
  data[at(7, 255, 7)] = 1
  const { position, color, index } = mesh(data).solid
  assert.ok(color.every(Number.isFinite))
  assert.equal(index.length, 36)
  const vertex = (i) => position.subarray(i * 3, i * 3 + 3)
  for (let i = 0; i < index.length; i += 3) {
    const a = vertex(index[i]),
      b = vertex(index[i + 1]),
      c = vertex(index[i + 2])
    const u = b.map((x, j) => x - a[j]),
      v = c.map((x, j) => x - a[j])
    const normal = u.map((_, j) => u[(j + 1) % 3] * v[(j + 2) % 3] - u[(j + 2) % 3] * v[(j + 1) % 3])
    const center = [7.5, 255.5, 7.5]
    assert.ok(normal.reduce((sum, n, j) => sum + n * (a[j] - center[j]), 0) > 0)
  }
})

test('underground culling keeps every surface quad and restores the entire mesh', () => {
  const data = chunk()
  data[at(1, 12, 2)] = 3
  data[at(2, 65, 3)] = 3
  const { solid } = mesh(data)
  const before = solid.index.slice().sort()
  const limit = partitionDeep(solid)
  assert.equal(limit, 36)
  assert.ok(solid.index.slice(0, limit).every((i) => solid.position[3 * i + 1] >= 65))
  assert.deepEqual(solid.index.slice().sort(), before)
})
