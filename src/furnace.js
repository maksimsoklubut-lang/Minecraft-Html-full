import { add, recipes, remove } from './items.js'

export const SECONDS = 4
// Repeated additions to a fractional clock can cross a boundary by a few
// billionths of a second. A batch saved at that instant is still valid.
const EPSILON = 1e-8
const smelting = recipes.filter((recipe) => recipe.station === 'furnace')
const outputs = new Set(smelting.map((recipe) => recipe.output))

export function validFurnace(entry, clock) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return false
  const { id, count, finish } = entry
  return (
    Number.isFinite(clock) &&
    clock >= 0 &&
    outputs.has(id) &&
    Number.isInteger(count) &&
    count >= 1 &&
    count <= 64 &&
    Number.isFinite(finish) &&
    finish >= count * SECONDS &&
    finish <= clock + count * SECONDS + EPSILON
  )
}

// Each furnace has one output stack. A single deadline determines how much
// is ready, even after a save or a trip outside the loaded chunks.
export function furnaceState(w, key) {
  const entry = w.furnaces[key]
  if (!entry) return null
  const { id, count, finish } = entry
  const left = finish - w.clock
  const pending = Math.ceil(Math.max(0, left - EPSILON) / SECONDS)
  const remaining = pending ? Math.min(SECONDS, left - (pending - 1) * SECONDS) : 0
  return { id, count, ready: count - pending, pending, remaining, progress: 1 - remaining / SECONDS }
}

function preview(w, key, recipe) {
  if (!smelting.includes(recipe)) return null
  const entry = w.furnaces[key]
  if (entry && (entry.id !== recipe.output || entry.count + recipe.count > 64)) return null
  // remove() replaces slots, so a failed ingredient check cannot consume
  // raw material, fuel or any earlier part of a stack.
  const next = w.pack.slice()
  for (const [id, count] of recipe.inputs) if (!remove(next, id, count)) return null
  return next
}

export function canQueue(w, key, recipe) {
  return preview(w, key, recipe) !== null
}

export function enqueue(w, key, recipe) {
  const next = preview(w, key, recipe)
  if (!next) return false
  const entry = w.furnaces[key]
  const start = Math.max(w.clock, entry?.finish ?? 0)
  for (let i = 0; i < next.length; i++) w.pack[i] = next[i]
  w.furnaces[key] = {
    id: recipe.output,
    count: (entry?.count ?? 0) + recipe.count,
    finish: start + SECONDS * recipe.count
  }
  return true
}

export function collect(w, key) {
  const state = furnaceState(w, key)
  if (!state?.ready) return 0
  const moved = state.ready - add(w.pack, state.id, state.ready)
  if (moved === state.count) delete w.furnaces[key]
  else w.furnaces[key].count -= moved
  return moved
}
