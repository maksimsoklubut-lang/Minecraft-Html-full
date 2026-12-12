import { blocks } from './blocks.js';

let context;
let master;
let volume = .7;
const samples = new Map();

export function setVolume(value) {
  volume = Math.min(1, Math.max(0, value));
  if (master) master.gain.value = volume;
}

const levels = { click: .45, place: .55, break: .65, step: .28, jump: .38, splash: .5, hurt: .7 };

function sampleFor(event, material) {
  if (event === 'click' || event === 'hurt' || event === 'splash') return event;
  if (material === 'water') return 'swim';
  if (material === 'glass') {
    if (event === 'break') return 'glass';
    material = 'stone';
  }
  const moving = event === 'step' || event === 'jump';
  const action = moving && material !== 'cloth' && material !== 'snow' ? 'step' : 'dig';
  return `${action}-${material}`;
}

function loadSample(name) {
  // Cache the promise immediately, including while a first footstep is loading.
  if (!samples.has(name)) {
    const url = new URL(`../assets/audio/${name}.ogg`, import.meta.url);
    samples.set(name, fetch(url)
      .then(response => response.arrayBuffer())
      .then(data => context.decodeAudioData(data))
      .catch(() => null));
  }
  return samples.get(name);
}

// Trigger the first sound from a user gesture to unlock Web Audio on mobile.
export async function play(event, id = 1) {
  if (!volume || !globalThis.AudioContext || !levels[event]) return;
  if (!context) {
    context = new AudioContext();
    master = context.createGain();
    master.gain.value = volume;
    master.connect(context.destination);
  }
  if (context.state !== 'running') context.resume().catch(() => {});
  const started = performance.now();
  const buffer = await loadSample(sampleFor(event, blocks[id]?.sound || 'stone'));
  // Missing codecs or slow first downloads must not interrupt gameplay.
  if (!buffer || !volume || performance.now() - started > 500) return;
  const source = context.createBufferSource();
  const gain = context.createGain();
  source.buffer = buffer;
  source.playbackRate.value = event === 'click' ? 1 :
    (event === 'place' ? .85 : 1) + Math.random() * .12;
  gain.gain.value = levels[event];
  source.connect(gain).connect(master);
  source.start();
}
