import { asset } from './files.js'
import { blocks } from './blocks.js'

let context
let master
let volume = 0.7
const samples = new Map()

export function setVolume(value) {
  volume = Math.min(1, Math.max(0, value))
  if (master) master.gain.value = volume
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
