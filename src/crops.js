// The seed identifies the crop in a save. Carrots and potatoes can be
// planted directly. Pre-0.6 wheat plots have no seed field.
const crops = [
  { seed: 78, first: 81, ripe: 84, name: 'wheat' },
  { seed: 86, first: 91, ripe: 94, name: 'carrots' },
  { seed: 87, first: 95, ripe: 98, name: 'potatoes' }
]
const seeds = new Map()
const stages = new Map()
for (const crop of crops) {
  seeds.set(crop.seed, crop)
  for (let id = crop.first; id <= crop.ripe; id++) stages.set(id, crop)
}
export const cropForBlock = (id) => stages.get(id)
export const cropForSeed = (id) => seeds.get(id)
export const ripeCrop = (id) => stages.has(id) && stages.get(id).ripe === id

// Two distinct locations in each 3x3 patch, including on the negative
// side of the origin. No new terrain or per-world discovery list needed.
export function rootAt(seed, { x, z, id }) {
  if (id !== 1 && id !== 29) return 0
  const a = Math.floor(x / 3),
    b = Math.floor(z / 3)
  const hash = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ seed) >>> 0
  const cell = x - a * 3 + 3 * (z - b * 3)
  const offset = (cell + hash) % 9
  return offset === 0 ? 86 : offset === 4 ? 87 : 0
}
