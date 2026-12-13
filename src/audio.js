import { asset } from './files.js'
import { blocks } from './blocks.js'

let context
let master
let volume = 0.7
const samples = new Map()

export function setVolume(value) {
  volume = Math.min(1, Math.max(0, value))
  if (master) master.gain.value = volume
  if (!volume) setRain(0)
}

const levels = {
  click: 0.45,
  pickup: 0.48,
  till: 0.55,
  eat: 0.5,
  place: 0.55,
  break: 0.65,
  step: 0.28,
  jump: 0.38,
  splash: 0.5,
  hurt: 0.7
}

const directSamples = new Set(['click', 'pickup', 'hurt', 'splash', 'till', 'eat'])
function sampleFor(event, material) {
  if (directSamples.has(event)) return event
  if (material === 'water') return 'swim'
  if (material === 'glass') {
    if (event === 'break') return 'glass'
    material = 'stone'
  }
  const moving = event === 'step' || event === 'jump'
  const action = moving && material !== 'cloth' && material !== 'snow' ? 'step' : 'dig'
  return `${action}-${material}`
}

function loadSample(name) {
  // Cache the promise immediately, including while a first footstep is loading.
  if (!samples.has(name)) {
    const url = asset(`audio/${name}.ogg`)
    samples.set(
      name,
      fetch(url)
        .then((response) => response.arrayBuffer())
        .then((data) => context.decodeAudioData(data))
        .catch(() => null)
    )
  }
  return samples.get(name)
}

// The rain recording fades at both ends. Overlap those fades once on decode
// so the loop maintains a steady volume without a second voice or a timer.
const overlap = 0.32
let rainBuffer, rainSource, rainGain
let rainLevel = 0
function prepareRain(buffer) {
  if (!buffer) return
  const n = Math.round(overlap * buffer.sampleRate)
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const data = buffer.getChannelData(channel)
    for (let i = 0; i < n; i++) data[data.length - n + i] += data[i]
  }
  rainBuffer = buffer
  // The player may have entered shelter, muted or quit while decoding.
  const current = rainLevel
  rainLevel = 0
  setRain(current)
}

export function setRain(level) {
  // Reuse the context unlocked by a user gesture. Round a slow weather
  // transition to a few gain changes per second and smooth them in Web Audio.
  const audible = level > 0 && volume && context?.state === 'running'
  const target = audible ? Math.round(Math.min(1, level) * 32) / 32 : 0
  if (target === rainLevel) return
  rainLevel = target
  if (!target) {
    if (rainSource) {
      const now = context.currentTime
      rainGain.gain.setTargetAtTime(0, now, 0.025)
      rainSource.stop(context.state === 'running' ? now + 0.15 : now)
      rainSource = rainGain = null
    }
    return
  }
  if (rainBuffer === undefined) {
    rainBuffer = null // Loading or unavailable. Never queue another decode.
    loadSample('rain').then(prepareRain)
  }
  if (!rainBuffer) return
  if (!rainSource) {
    rainSource = context.createBufferSource()
    rainSource.buffer = rainBuffer
    rainSource.loop = true
    rainSource.loopStart = overlap
    rainGain = context.createGain()
    rainGain.gain.value = 0
    rainSource.connect(rainGain).connect(master)
    rainSource.start()
  }
  rainGain.gain.setTargetAtTime(target * 0.3, context.currentTime, 0.09)
}

// Short, distinct intervals help players notice a visitor beyond their
// screen. Synthesizing the notes keeps the portable build self-contained.
export function chime(reward = false) {
  if (!volume || context?.state !== 'running') return
  const notes = reward ? [523, 659, 784] : [330, 220]
  for (let i = 0; i < notes.length; i++) {
    const t = context.currentTime + i * (reward ? 0.09 : 0.18)
    const voice = context.createOscillator()
    const envelope = context.createGain()
    voice.type = 'triangle'
    voice.frequency.value = notes[i]
    envelope.gain.setValueAtTime(0, t)
    envelope.gain.linearRampToValueAtTime(0.14, t + 0.012)
    envelope.gain.exponentialRampToValueAtTime(0.0001, t + 0.48)
    voice.connect(envelope).connect(master)
    voice.start(t)
    voice.stop(t + 0.5)
  }
}

// Trigger the first sound from a user gesture to unlock Web Audio on mobile.
export async function play(event, id = 1) {
  if (!volume || !globalThis.AudioContext || !levels[event]) return
  if (!context) {
    context = new AudioContext()
    master = context.createGain()
    master.gain.value = volume
    master.connect(context.destination)
  }
  if (context.state !== 'running') context.resume().catch(() => {})
  const started = performance.now()
  const buffer = await loadSample(sampleFor(event, blocks[id]?.sound || 'stone'))
  // Missing codecs or slow first downloads must not interrupt gameplay.
  if (!buffer || !volume || performance.now() - started > 500) return
  const source = context.createBufferSource()
  const gain = context.createGain()
  source.buffer = buffer
  source.playbackRate.value =
    event === 'click' ? 1 : (event === 'place' ? 0.85 : 1) + Math.random() * 0.12
  gain.gain.value = levels[event]
  source.connect(gain).connect(master)
  source.start()
}
