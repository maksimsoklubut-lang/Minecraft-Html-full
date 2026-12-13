import { isCrop } from './blocks.js'
import { cropForSeed, ripeCrop } from './crops.js'
import { add, durability, mine } from './items.js'
import { newVitals, nutrition } from './vitals.js'
import { prepareStart } from './spawn.js'

export const chestKey = (hit) => [hit.x, hit.y, hit.z].join(',')
export const stationFor = (id) =>
  id === 61 ? 'table' : id === 62 || id === 85 ? 'furnace' : id === 63 ? 'chest' : null

// Keep the touch label and the action behind it in sync. A vegetable
// pointed at a growing crop or its soil should never be eaten by mistake.
export function useAction(id, target, down) {
  if (!down && stationFor(target)) return 'Use'
  if (!down && ripeCrop(target)) return 'Harvest'
  if (cropForSeed(id)) {
    if (target === 80) return 'Plant'
    if (isCrop(target)) return 'Use'
  }
  if (nutrition(id)) return 'Eat'
  if (id === 79 && (target === 1 || target === 2 || target === 29)) return 'Till'
  return 'Use'
}

export function eatSelected(w, vitals) {
  const stack = w.pack[w.slot]
  if (!stack || !nutrition(stack.id)) return { error: 'Select food' }
  if (w.vitals.hunger >= 20) return { error: 'Already full' }
  const next = w.pack.slice()
  next[w.slot] = stack.count === 1 ? null : { ...stack, count: stack.count - 1 }
  if (stack.id === 90 && add(next, 89)) return { error: 'Make room for an empty bowl' }
  if (!vitals.eat(stack.id)) return { error: 'Cannot eat now' }
  w.pack = next
  syncBelt(w)
  return { id: stack.id }
}

// The first row of the pack is the source of truth for survival slots.
// Mirror IDs only for the existing renderer and the portable save format.
export function syncBelt(w) {
  for (let i = 0; i < 9; i++) w.hotbar[i] = w.pack[i]?.id || 0
}

export function prepareSurvival(w, farm = false) {
  w.mode = 'survival'
  w.pack = Array(36).fill(null)
  w.pack[8] = { id: 65, count: 3, wear: 0 }
  w.chests = {}
  w.drops = []
  w.lostPacks = []
  w.keepInventory ??= true
  w.crops = {}
  w.furnaces = {}
  w.clock = 0
  w.vitals = newVitals()
  w.peakY = null
  prepareStart(w, farm)
  syncBelt(w)
  return w
}
export function spend(w) {
  const stack = w.pack[w.slot]
  if (stack && --stack.count === 0) w.pack[w.slot] = null
  syncBelt(w)
}

// Move, stack, split or swap. Touch and mouse share the same operation.
export function moveStack(from, i, to, j, half = false) {
  const a = from[i],
    b = to[j]
  if (!a || (from === to && i === j)) return
  if (b && (a.id !== b.id || durability(a.id) || b.count === 64)) {
    if (!half) {
      to[j] = a
      from[i] = b
    }
    return
  }
  const qty = Math.min(half ? Math.ceil(a.count / 2) : a.count, 64 - (b?.count || 0))
  if (b) b.count += qty
  else to[j] = { ...a, count: qty }
  a.count -= qty
  if (a.count === 0) from[i] = null
}

export function takeBlock(w, world, hit, roll = Math.random, ground = null) {
  const { x, y, z, id } = hit
  if (y === 0 || world.get(x, y, z) !== id) return { error: 'Cannot mine here' }
  const key = chestKey(hit)
  if (id === 63 && w.chests[key]?.some(Boolean)) return { error: 'Empty the chest first' }
  if ((id === 62 || id === 85) && w.furnaces?.[key]) return { error: 'Collect the furnace output first' }
  if (id === 80 && isCrop(world.get(x, y + 1, z))) return { error: 'Harvest the crop first' }
  const tool = w.pack[w.slot]
  const result = mine(id, tool?.id || 0)
  if (!Number.isFinite(result.seconds)) return { error: 'Unbreakable' }
  const { drop, count } = result
  const leaf = id === 5 || id === 20 || id === 22
  const loot = leaf && roll() < 0.18 ? 65 : drop
  // Stage all additions before deleting a voxel. A full pack must not
  // destroy a placed workstation or consume a tool use.
  const next = w.pack.map((s) => s && { ...s })
  const max = isCrop(id) ? 0 : durability(tool?.id || 0)
  const broken = max > 0 && ++next[w.slot].wear >= max
  if (broken) next[w.slot] = null
  const extra = []
  function gather(item, qty) {
    const left = add(next, item, qty)
    if (left) extra.push({ id: item, count: left, wear: 0 })
  }
  if (loot) gather(loot, loot === 65 ? 1 : count)
  if (id === 84) gather(78, 2)
  if (extra.length && !ground?.room(extra.length))
    return { error: ground ? 'Pick up dropped items first' : 'Backpack full' }
  if (!world.set(x, y, z, 0)) return { error: 'Cannot mine here' }
  for (const stack of extra) ground.leave(stack, x + 0.5, y + 0.2, z + 0.5)
  if (id === 63) delete w.chests[key]
  if (isCrop(id)) delete w.crops[key]
  w.pack = next
  syncBelt(w)
  return extra.length ? { loot, broken, dropped: true } : { loot, broken }
}
