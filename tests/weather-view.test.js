import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '../vendor/three.js'
import { View } from '../src/view.js'
import { WeatherView } from '../src/weather-view.js'

test('rain and splashes share one camera-relative batch, reused for snow', () => {
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera()
  camera.position.set(1e8, 64, -1e8)
  const view = new WeatherView(scene, 2)
  const weather = {
    count: 2,
    rain: 1,
    snow: 0,
    particles: new Float64Array([
      1e8 + 0.5,
      65,
      -1e8 - 1.25,
      0.25,
      0.5,
      1e8 + 0.25,
      63,
      -1e8 - 1.5,
      0.125,
      -0.5
    ])
  }
  view.update(weather, camera, 1, 640)
  assert.equal(scene.children.length, 1)
  const { mesh, data } = view
  assert.equal(mesh.material.depthTest, true)
  assert.equal(mesh.material.depthWrite, false)
  assert.equal(mesh.geometry.instanceCount, 2)
  assert.deepEqual([...data.array], [0.5, 1, -1.25, 0.25, 0.5, 0.25, -1, -1.5, 0.125, -0.5])
  const pixelScale = mesh.material.uniforms.pixelScale.value
  const range = data.updateRanges[0]
  assert.equal(range.count, 10)
  data.clearUpdateRanges()
  view.update({ ...weather, count: 1, rain: 0, snow: 1 }, camera, 0, 320)
  assert.equal(mesh.material.uniforms.snow.value, true)
  assert.equal(mesh.material.uniforms.pixelScale.value, pixelScale * 2)
  assert.equal(mesh.geometry.attributes.drop.data, data)
  assert.equal(data.updateRanges[0], range)
  assert.equal(range.count, 5)
  view.update(null)
  assert.equal(mesh.geometry.instanceCount, 0)
  assert.equal(mesh.visible, false)
})

test('cloud cover reduces visibility without changing the daylight clock or underwater fog', () => {
  const view = Object.create(View.prototype)
  view.scene = new T.Scene()
  view.scene.fog = new T.Fog()
  view.camera = new T.PerspectiveCamera()
  view.overcast = new T.Color()
  view.sky = new T.Mesh()
  view.sky.material.uniforms = {
    sun: { value: new T.Vector3() },
    horizon: { value: new T.Color() },
    light: {},
    clock: {},
    clouds: {},
    rain: {},
    snow: {}
  }
  view.target = new T.Object3D()
  view.chips = { visible: false }
  view.world = {
    solid: { color: new T.Color() },
    water: { color: new T.Color() },
    waterFrame: {},
    lamps: { nearest: () => [] },
    lampUniforms: { lampCount: {} }
  }
  view.renderer = { domElement: { height: 640 }, setClearColor() {}, render() {} }
  const player = { x: 0, eyeY: 65, z: 0, pitch: 0, yaw: 0 }
  const draw = (weather) => view.draw(player, null, 0.25, 0, 5, true, [], [], weather)
  const day = draw(null)
  assert.equal(view.precipitation, undefined)
  const { fog } = view.scene
  const clear = fog.color.clone()
  assert.equal(fog.far, 80)
  const rain = { rain: 1, snow: 0, count: 1, particles: new Float64Array([0, 65, -3, 0.3, 0.5]) }
  assert.equal(draw(rain), day)
  assert.ok(fog.far < 80)
  assert.ok(fog.color.b < clear.b)
  assert.equal(view.precipitation.mesh.visible, true)
  player.underwater = true
  draw(rain)
  assert.equal(view.sky.visible, false)
  assert.equal(view.precipitation.mesh.visible, false)
  assert.equal(fog.far, 16)
  player.underwater = false
  draw(null)
  assert.equal(view.sky.visible, true)
  assert.equal(fog.far, 80)
  assert.ok(fog.color.equals(clear))
  assert.equal(view.precipitation.mesh.visible, false)
})
