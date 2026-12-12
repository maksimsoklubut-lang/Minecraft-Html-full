import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { Scene, ShaderLib } from '../vendor/three.js'
import { Lamps } from '../src/lamps.js'
import { LiteWorld } from '../src/lite-world.js'
import { World } from '../src/world.js'

const index = (x, y, z) => y * 256 + (z & 15) * 16 + (x & 15)
const record = () => ({ seed: 27, flat: true, edits: { '-1,0': { [index(-1, 67, 2)]: 43 } } })

test('protection spans negative chunk borders and includes exactly six blocks in 3D', () => {
  const lamps = new Lamps()
  const chunk = { key: '-1,-1', cx: -1, cz: -1, data: new Uint8Array(65536) }
  chunk.data[index(-1, 255, -2)] = 32
  lamps.load(chunk)
  assert.deepEqual(lamps.nearest(0, 255, 0), [{ x: -0.5, y: 255.5, z: -1.5 }])
  assert.equal(lamps.protects(5.5, 255.5, -1.5), true)
  assert.equal(lamps.protects(5.5, 255.4, -1.5), false)
  assert.equal(lamps.protects(2.5, 251.5, 0.5), true)
  assert.equal(lamps.protects(-0.5, 249.4, -1.5), false)
  assert.equal(lamps.nearest(0, 210, 0).length, 0)
})

test('rendering selects four nearest lamps, including edits made while stationary', () => {
  const lamps = new Lamps()
  const chunk = { key: '0,0', cx: 0, cz: 0, data: new Uint8Array(65536) }
  for (const x of [14, 8, 2, 1, 4, 3]) chunk.data[index(x, 65, 0)] = x === 14 ? 43 : 32
  lamps.load(chunk)
  const nearest = (x) => lamps.nearest(x, 65, 0).map((p) => p.x)
  assert.deepEqual(nearest(0), [1.5, 2.5, 3.5, 4.5])
  assert.ok(lamps.protects(19, 65, 0))
  assert.deepEqual(nearest(15), [14.5, 8.5, 4.5, 3.5])
  lamps.edit(chunk, index(8, 65, 0), 0)
  assert.deepEqual(nearest(15), [14.5, 4.5, 3.5, 2.5])
  lamps.edit(chunk, index(10, 65, 0), 32)
  assert.deepEqual(nearest(15), [14.5, 10.5, 4.5, 3.5])
  lamps.unload(chunk)
  assert.deepEqual(nearest(15), [])
})

test('starter cabin lamps include natural lights and respect saved removals', () => {
  const world = new LiteWorld({
    seed: 12345,
    flat: false,
    edits: { '0,-1': { [index(8, 65, -16)]: 0 } }
  })
  world.move(8, -16, 0)
  assert.equal(world.lamps.protects(8, 65, -16), false)
  world.move(16, -16, 0)
  assert.equal(world.lamps.protects(16, 65, -16), true)
  world.dispose()
})

for (const RenderWorld of [World, LiteWorld]) {
  test(RenderWorld.name + ' streams, edits and unloads both light sources', async (t) => {
    const world =
      RenderWorld === World
        ? new World(new Scene(), null, record(), assert.fail)
        : new LiteWorld(record())
    t.after(() => world.dispose())
    async function move(x) {
      world.move(x, 2, 0)
      for (let i = 0; i < 250 && world.progress() !== 1; i++) await wait(5)
      assert.equal(world.progress(), 1)
    }
    const protectedSpot = () => world.lamps.protects(-1, 67, 2)
    await move(-1)
    assert.ok(protectedSpot())
    world.set(-1, 67, 2, 9)
    assert.equal(protectedSpot(), false)
    world.set(-1, 67, 2, 32)
    assert.ok(protectedSpot())
    await move(80)
    assert.equal(protectedSpot(), false)
    await move(-1)
    assert.ok(protectedSpot())
    world.dispose()
    assert.equal(protectedSpot(), false)
  })
}

test('terrain and water share live lamp uniforms and keep atlas animation', () => {
  const world = new World(new Scene(), null, record(), assert.fail)
  for (const material of [world.solid, world.water]) {
    const shader = { ...ShaderLib.basic, uniforms: {} }
    material.onBeforeCompile(shader)
    assert.ok(shader.vertexShader.includes('modelMatrix * vec4(position'))
    assert.ok(shader.fragmentShader.includes('lampCenters[i]'))
    assert.equal(shader.uniforms.lampCount, world.lampUniforms.lampCount)
    assert.equal(shader.uniforms.lampCenters, world.lampUniforms.lampCenters)
    assert.equal(shader.uniforms.waterFrame, material === world.water ? world.waterFrame : undefined)
  }
  world.dispose()
})
