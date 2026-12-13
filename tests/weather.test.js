import test from 'node:test'
import assert from 'node:assert/strict'
import { Weather, forecast, weatherPeriod } from '../src/weather.js'
import { validateWorld } from '../src/saves.js'
import { LiteWorld } from '../src/lite-world.js'
import { prepareSurvival, syncBelt } from '../src/survival.js'
import { Production } from '../src/production.js'

const player = { x: -3.5, y: 65, eyeY: 66.62, z: 2.5 }
const openSky = { roof: () => 65 }
const fresh = () => ({
  id: 'weather',
  name: 'Field',
  seed: 12345,
  flat: true,
  mode: 'creative',
  updated: 1,
  time: 0.25,
  player: null,
  slot: 0,
  hotbar: Array(9).fill(1),
  edits: {}
})
const roundtrip = (w) => validateWorld(JSON.parse(JSON.stringify(w)))

test('legacy worlds start clear with a predictable forecast and no roof or particle work', () => {
  const record = roundtrip(fresh())
  assert.equal(record.weather, undefined)
  const weather = new Weather(record, {
    roof() {
      assert.fail('Unnecessary roof lookup')
    }
  })
  assert.deepEqual(forecast(record, 65), { kind: 'clear', next: 'rain', seconds: 96 })
  weather.advance(12.5)
  weather.update(player)
  assert.equal(weather.count, 0)
  assert.equal(weather.particles.length, 0)
  assert.equal(weather.volume, 0)
  assert.deepEqual(roundtrip(record).weather, { mode: 'auto', time: 12.5 })
})

test('shower fades, changes with elevation, survives save and resumes after a fixed override', () => {
  const w = fresh()
  let weather = new Weather(w, openSky)
  const start = forecast(w, player.y).seconds
  assert.equal(forecast(w, 86).next, 'snow')
  weather.advance(start + 3.5)
  weather.update(player)
  assert.equal(weather.rain, 0.5)
  const saved = roundtrip(w)
  weather = new Weather(saved, openSky)
  weather.advance(3.5)
  weather.update(player)
  assert.equal(weather.rain, 1)
  assert.equal(weather.snow, 0)
  assert.equal(weather.waters(1, 85, 1), true)
  const high = { ...player, y: 86, eyeY: 87.62 }
  weather.update(high)
  assert.equal(weather.snow, 1)
  assert.equal(weather.rain, 0)
  assert.equal(weather.volume, 0)
  assert.equal(weather.waters(1, 86, 1), false)
  assert.equal(weather.waters(1, 85, 1), true)
  const forecastBefore = forecast(saved, 86)
  assert.equal(forecastBefore.kind, 'snow')
  assert.equal(forecastBefore.next, 'clear')
  saved.weather.mode = 'rain'
  weather.advance(17)
  weather.update(high)
  assert.equal(weather.rain, 1)
  assert.equal(weather.waters(1, 86, 1), true)
  assert.deepEqual(forecast(saved, 86), { kind: 'rain' })
  saved.weather.mode = 'auto'
  weather.advance(0)
  assert.deepEqual(forecast(saved, 86), forecastBefore)
  weather.advance(forecastBefore.seconds - 3.5)
  assert.equal(weather.intensity, 0.5)
  weather.advance(3.5)
  weather.update(player)
  assert.equal(weather.count, 0)
  assert.equal(weather.rain, 0)
})

test('forecasts across interval and cycle boundaries point to the next seeded shower', () => {
  for (const seed of [0, 1, -29, 12345, 2147483647]) {
    const w = { ...fresh(), seed, weather: { mode: 'auto', time: weatherPeriod - 2 } }
    const weather = new Weather(w, openSky)
    const delay = forecast(w, 65).seconds
    assert.ok(delay >= 72 && delay <= 112)
    weather.advance(2)
    assert.equal(w.weather.time, 0)
    assert.equal(forecast(w, 65).seconds, delay - 2)
    for (let i = 0; i < 5; i++) {
      const before = forecast(w, 65)
      assert.equal(before.kind, 'clear')
      weather.advance(before.seconds)
      const during = forecast(w, 65)
      assert.equal(during.kind, 'rain')
      assert.ok(during.seconds >= 65 && during.seconds <= 90)
      weather.advance(during.seconds)
    }
  }
})

test('import validates the weather state without copying untrusted fields', () => {
  const w = fresh()
  w.weather = { mode: 'snow', time: 182.1, particles: [1, 2, 3] }
  assert.deepEqual(roundtrip(w).weather, { mode: 'snow', time: 182.1 })
  for (const weather of [
    null,
    [],
    true,
    {},
    { mode: 'rain', time: -1 },
    { mode: 'auto', time: NaN },
    { mode: 'auto', time: Infinity },
    { mode: 'rain', time: '8' },
    { mode: 'hail', time: 2 },
    { mode: 'clear', time: weatherPeriod },
    { mode: ['snow'], time: 0 }
  ]) {
    assert.throws(() => validateWorld({ ...w, weather }), /weather/)
  }
})

for (const lite of [false, true])
  test(
    (lite ? 'Canvas' : 'WebGL') +
      ' precipitation respects roofs, underwater state and the particle switch',
    () => {
      let ceiling = 70
      const world = { roof: (x, z) => (x < 0 ? ceiling : z < 0 ? Infinity : 65) }
      const w = fresh()
      const weather = new Weather(w, world, lite)
      weather.state.mode = 'rain'
      weather.advance(1)
      weather.update(player, false)
      assert.equal(weather.particles.length, 0)
      assert.ok(weather.volume > 0 && weather.volume < 1)
      assert.equal(weather.waters(-4, 65, 2), false)
      assert.equal(weather.waters(1, 65, 1), true)
      weather.update(player)
      const buffer = weather.particles
      assert.ok(weather.count > 0 && weather.count * 5 <= buffer.length)
      let splashes = 0
      for (let i = 0; i < weather.count * 5; i += 5) {
        const floor = world.roof(Math.floor(buffer[i]), Math.floor(buffer[i + 2]))
        assert.ok(buffer[i + 1] - buffer[i + 3] / 2 >= floor)
        if (buffer[i + 4] < 0) splashes++
      }
      assert.ok(splashes > 0)
      ceiling = 65
      weather.advance(0.1)
      weather.update(player)
      assert.equal(weather.volume, 1)
      assert.equal(weather.particles, buffer)
      weather.update({ ...player, underwater: true })
      assert.equal(weather.count, 0)
      assert.equal(weather.volume, 0)
      weather.state.mode = 'snow'
      weather.advance(0.1)
      weather.update(player)
      assert.equal(weather.waters(-4, 65, 2), false)
      assert.ok(weather.count > 0)
      for (let i = 4; i < weather.count * 5; i += 5) assert.ok(buffer[i] > 0)
    }
  )

function garden(t, mode) {
  const w = prepareSurvival(fresh())
  w.weather = { mode, time: 0 }
  const world = new LiteWorld(w)
  t.after(() => world.dispose())
  world.move(8, 8, 0)
  const weather = new Weather(w, world, true)
  const production = new Production(w, world, weather)
  const key = '8,65,8'
  world.set(8, 64, 8, 80)
  w.pack[0] = { id: 87, count: 1, wear: 0 }
  syncBelt(w)
  const plant = () => production.use({ x: 8, y: 64, z: 8, id: 80 })
  return { w, world, weather, production, key, plant }
}

test('rain hydrates new plots even with particles disabled, while a glass roof keeps them dry', (t) => {
  const a = garden(t, 'rain')
  a.weather.update(player, false)
  assert.equal(a.plant().duration, 30)
  const b = garden(t, 'rain')
  b.world.set(8, 75, 8, 10)
  assert.equal(b.plant().duration, 60)
  b.production.advance(20)
  assert.equal(b.world.get(8, 65, 8), 96)
  b.world.set(8, 75, 8, 0)
  b.production.advance(2)
  assert.deepEqual(b.w.crops[b.key], { planted: 11, duration: 30, seed: 87 })
  assert.equal(b.world.get(8, 65, 8), 96)
  assert.deepEqual(roundtrip(b.w), b.w)
  b.weather.state.mode = 'clear'
  b.weather.advance(0)
  b.production.advance(18.9)
  assert.equal(b.world.get(8, 65, 8), 97)
  b.production.advance(0.1)
  assert.equal(b.world.get(8, 65, 8), 98)
  assert.equal(b.production.waiting.size, 0)
})

test('snow leaves crops dry and rain never forces distant chunks to load', (t) => {
  const { w, world, weather, production, key, plant } = garden(t, 'snow')
  assert.equal(plant().duration, 60)
  world.move(300, 300, 0)
  weather.state.mode = 'rain'
  weather.advance(9)
  production.advance(9)
  assert.equal(world.get(8, 65, 8), -1)
  assert.equal(w.crops[key].duration, 60)
  world.move(8, 8, 0)
  production.advance(1)
  assert.equal(w.crops[key].duration, 30)
  production.advance(25)
  assert.equal(world.get(8, 65, 8), 98)
  assert.deepEqual(roundtrip(w), w)
})
