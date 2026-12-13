import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as tick } from 'node:timers/promises'

async function setup(t, decodeRain) {
  const previous = globalThis.AudioContext
  const loops = [],
    targets = []
  let context,
    decodes = 0
  t.mock.method(globalThis, 'fetch', async (url) => ({ arrayBuffer: () => url }))
  const connect = (node) => node
  globalThis.AudioContext = class {
    constructor() {
      context = this
      this.state = 'running'
      this.currentTime = 10
    }
    decodeAudioData(url) {
      if (!url.endsWith('rain.ogg')) return {}
      decodes++
      return decodeRain()
    }
    createGain() {
      return { connect, gain: { setTargetAtTime: (level) => targets.push(level) } }
    }
    createBufferSource() {
      return {
        connect,
        playbackRate: {},
        start() {
          if (this.loop) loops.push(this)
        },
        stop(time) {
          this.stopped = time
        }
      }
    }
  }
  t.after(() => {
    if (previous) globalThis.AudioContext = previous
    else delete globalThis.AudioContext
  })
  const audio = await import('../src/audio.js?' + encodeURIComponent(t.name))
  audio.setRain(1)
  assert.equal(context, undefined)
  await audio.play('click')
  return { ...audio, context, loops, targets, decodes: () => decodes }
}

test('rain tracks the latest level across slow decode, pause, shelter and mute', async (t) => {
  let finish
  const pending = new Promise((resolve) => {
    finish = resolve
  })
  const { setRain, setVolume, context, loops, targets, decodes } = await setup(t, () => pending)
  setRain(1)
  setRain(0.5)
  setRain(0)
  const data = new Float32Array(200).fill(0.25)
  finish({ sampleRate: 100, numberOfChannels: 1, getChannelData: () => data })
  await tick()
  assert.equal(loops.length, 0)
  assert.equal(data.at(-1), 0.5)
  for (let i = 0; i < 100; i++) setRain(1)
  assert.equal(loops.length, 1)
  assert.equal(loops[0].loopStart, 0.32)
  assert.equal(targets.length, 1)
  setRain(0.25)
  assert.equal(targets[1], targets[0] / 4)
  setVolume(0)
  assert.equal(targets.at(-1), 0)
  assert.ok(loops[0].stopped > context.currentTime)
  setVolume(1)
  context.state = 'suspended'
  setRain(1)
  assert.equal(loops.length, 1)
  context.state = 'running'
  setRain(1)
  assert.equal(loops.length, 2)
  assert.equal(decodes(), 1)
})

test('an unsupported rain codec stays silent without retrying every frame', async (t) => {
  const { setRain, loops, decodes } = await setup(t, () => Promise.reject(new Error('codec')))
  setRain(1)
  await tick()
  setRain(0)
  setRain(1)
  await tick()
  assert.equal(decodes(), 1)
  assert.equal(loops.length, 0)
})
