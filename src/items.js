import { isInventoryItem } from './blocks.js'
import { cropForBlock } from './crops.js'

// Stable numeric IDs match the atlas and saved worlds. Slot updates replace
// objects rather than mutating them, so crafting can safely stage a shallow copy.
const uses = [60, 132, 251] // wood, stone, iron
export function durability(id) {
  if (id === 79) return uses[0]
  return id >= 70 && id <= 75 ? uses[(id - 70) % 3] : 0
}

export function amount(pack, id) {
  let total = 0
  for (const slot of pack) if (slot?.id === id) total += slot.count
  return total
}

// Return what the caller still needs to store (or leave in the world).
export function add(pack, id, count = 1, wear = 0) {
  if (!Number.isSafeInteger(count) || count <= 0 || !isInventoryItem(id)) return count
  const max = durability(id) ? 1 : 64
  if (max > 1) {
    wear = 0
    // Fill matching stacks before occupying empty slots, including the hotbar.
    for (let i = 0; i < pack.length && count; i++) {
      const slot = pack[i]
      if (slot?.id !== id || slot.count >= max) continue
      const moved = Math.min(max - slot.count, count)
      pack[i] = { ...slot, count: slot.count + moved }
      count -= moved
    }
  }
  for (let i = 0; i < pack.length && count; i++) {
    if (pack[i]) continue
    const moved = Math.min(max, count)
    pack[i] = { id, count: moved, wear }
    count -= moved
  }
  return count
}

export function remove(pack, id, count = 1) {
  if (!Number.isSafeInteger(count) || count < 0 || amount(pack, id) < count) return false
  for (let i = 0; i < pack.length && count; i++) {
    const slot = pack[i]
    if (slot?.id !== id) continue
    const moved = Math.min(slot.count, count)
    pack[i] = moved === slot.count ? null : { ...slot, count: slot.count - moved }
    count -= moved
  }
  return true
}

export const recipes = []
function recipe(station, output, count, ...inputs) {
  recipes.push({ station, output, count, inputs })
}

// Covers oak, birch and spruce without silently consuming a different wood.
const woods = [
  [4, 9],
  [19, 35],
  [21, 36]
]
for (const [log, plank] of woods) {
  recipe('hand', plank, 4, [log, 1])
  recipe('hand', 64, 4, [plank, 2])
  recipe('hand', 61, 1, [plank, 4])
  recipe('table', 63, 1, [plank, 8])
  recipe('table', 70, 1, [plank, 3], [64, 2])
  recipe('table', 73, 1, [plank, 3], [64, 2])
  recipe('table', 79, 1, [plank, 2], [64, 2]) // Wooden hoe
  recipe('table', 89, 4, [plank, 3]) // Bowls
}
recipe('hand', 76, 1, [77, 3]) // Bread
recipe('hand', 78, 3, [77, 1]) // Seeds from wheat
recipe('hand', 90, 1, [89, 1], [86, 1], [88, 1]) // Vegetable stew
recipe('table', 62, 1, [8, 8]) // Furnace
for (const [material, pick, axe] of [
  [8, 71, 74],
  [67, 72, 75]
]) {
  recipe('table', pick, 1, [material, 3], [64, 2])
  recipe('table', axe, 1, [material, 3], [64, 2])
}

// Storage blocks and hay bales can be unpacked in hand.
for (const [item, block] of [
  [67, 39],
  [68, 40],
  [69, 41],
  [77, 44]
]) {
  recipe('table', block, 1, [item, 9])
  recipe('hand', item, 9, [block, 1])
}

recipe('hand', 28, 1, [7, 4]) // Sandstone
recipe('hand', 33, 4, [3, 4]) // Stone bricks
recipe('hand', 34, 1, [33, 1], [5, 1]) // Mossy stone bricks
recipe('hand', 50, 1, [45, 1], [23, 1]) // Red wool
recipe('hand', 52, 1, [45, 1], [24, 1]) // Yellow wool
recipe('table', 32, 1, [10, 4], [66, 1], [67, 1]) // Lamp

// Include fuel in each transaction. Coal also supports efficient batches.
for (const [raw, output] of [
  [15, 67],
  [16, 68],
  [7, 10],
  [8, 3],
  [27, 11],
  [87, 88] // Baked potato
]) {
  recipe('furnace', output, 1, [raw, 1], [66, 1])
  recipe('furnace', output, 8, [raw, 8], [66, 1])
  for (const [log] of woods) recipe('furnace', output, 1, [raw, 1], [log, 1])
}

function preview(pack, recipe) {
  if (!recipe) return null
  const next = pack.slice()
  for (const [id, count] of recipe.inputs) {
    if (!remove(next, id, count)) return null
  }
  return add(next, recipe.output, recipe.count) === 0 ? next : null
}

export function canCraft(pack, recipe) {
  return preview(pack, recipe) !== null
}

export function craft(pack, recipe) {
  const next = preview(pack, recipe)
  if (!next) return false
  for (let i = 0; i < next.length; i++) pack[i] = next[i]
  return true
}

// Minimum pickaxe tiers. A weaker tool can break stone but cannot collect it.
const pickTier = new Map()
for (const id of [3, 8, 11, 14, 28, 33, 34, 38, 62]) pickTier.set(id, 1)
for (const id of [15, 39]) pickTier.set(id, 2)
for (const id of [16, 17, 37, 40, 41, 42]) pickTier.set(id, 3)
const wood = new Set([4, 9, 19, 21, 31, 35, 36, 61, 63])
const drops = new Map([
  [1, 2],
  [3, 8],
  [14, 66],
  [17, 69],
  [25, 78],
  [29, 2]
])

export function mine(id, tool = 0) {
  if (id === 80) return { seconds: 0.65, drop: 2, count: 1 }
  const crop = cropForBlock(id)
  if (crop) {
    if (id !== crop.ripe) return { seconds: 0.1, drop: crop.seed, count: 1 }
    // Mature wheat also returns seeds during harvest. Roots can be planted directly.
    if (crop.seed === 78) return { seconds: 0.1, drop: 77, count: 1 }
    return { seconds: 0.1, drop: crop.seed, count: 3 }
  }
  if (id === 85) id = 62
  if (!Number.isInteger(id) || id < 1 || id > 63 || id === 6 || id === 18) {
    return { seconds: Infinity, drop: 0, count: 0 }
  }
  const pick = tool >= 70 && tool <= 72 ? tool - 69 : 0
  const axe = tool >= 73 && tool <= 75 ? tool - 72 : 0
  const required = pickTier.get(id)
  let seconds,
    drop = drops.get(id) ?? id
  if (required) {
    const hardness = id === 37 ? 12 : id >= 14 && id <= 17 ? 3 : 1.8
    if (pick < required) {
      drop = 0
      seconds = hardness * 2.5
    } else {
      seconds = hardness / (pick * 2)
    }
  } else if (wood.has(id)) {
    seconds = 2 / (axe ? axe * 2 : 1)
  } else if ([23, 24, 25, 30].includes(id)) {
    seconds = 0.1
  } else if ([5, 20, 22, 10].includes(id)) {
    seconds = 0.25
  } else {
    seconds = 0.65
  }
  if (!drop) return { seconds, drop, count: 0, requiredTool: 69 + required }
  return { seconds, drop, count: 1 }
}
