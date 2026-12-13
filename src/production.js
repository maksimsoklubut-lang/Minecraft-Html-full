import { isCrop } from './blocks.js'
import { durability } from './items.js'
import { furnaceState } from './furnace.js'
import { chestKey, spend, syncBelt } from './survival.js'

// Check the soil and the layer below it once at planting. This also covers
// the gently sloped banks around lakes without scanning water every frame.
function watered(get, x, y, z) {
  for (let dx = -4; dx <= 4; dx++) {
    for (let dz = -4; dz <= 4; dz++) {
      if (dx * dx + dz * dz > 16) continue
      if (get(x + dx, y, z + dz) === 6 || get(x + dx, y - 1, z + dz) === 6) return true
    }
  }
  return false
}

export class Production {
  constructor(w, world) {
    this.w = w
    this.world = world
    w.clock ??= 0
    w.crops ??= {}
    w.furnaces ??= {}
    this.waiting = new Map()
    this.next = Infinity
    for (const key of Object.keys(w.crops)) this.syncCrop(key)
    for (const key of Object.keys(w.furnaces)) this.syncFurnace(key)
  }

  // When a chunk is out of range the saved edit is the source of truth.
  // Never load a distant chunk solely to change one growth stage.
  write(key, id) {
    const [x, y, z] = key.split(',').map(Number)
    const old = this.world.get(x, y, z)
    if (old === id) return
    if (old !== -1) {
      this.world.set(x, y, z, id)
      return
    }
    const chunk = Math.floor(x / 16) + ',' + Math.floor(z / 16)
    const edits = this.w.edits[chunk]
    const index = y * 256 + (z & 15) * 16 + (x & 15)
    if (edits?.[index] !== undefined) edits[index] = id
  }

  schedule(key, deadline) {
    if (deadline === undefined) this.waiting.delete(key)
    else {
      this.waiting.set(key, deadline)
      this.next = Math.min(this.next, deadline)
    }
  }

  syncCrop(key) {
    const { planted, duration } = this.w.crops[key]
    const step = duration / 3
    let stage = 0
    while (stage < 3 && planted + step * (stage + 1) <= this.w.clock) stage++
    this.write(key, 81 + stage)
    this.schedule(key, stage < 3 ? planted + step * (stage + 1) : undefined)
  }

  syncFurnace(key) {
    const burning = furnaceState(this.w, key)?.pending > 0
    this.write(key, burning ? 85 : 62)
    this.schedule(key, burning ? this.w.furnaces[key].finish : undefined)
  }

  advance(seconds) {
    const w = this.w
    w.clock += seconds
    // Only unfinished work has a deadline. Idle frames cost one comparison.
    if (w.clock < this.next) return
    this.next = Infinity
    for (const [key, deadline] of this.waiting) {
      if (deadline > w.clock) this.next = Math.min(this.next, deadline)
      else if (w.crops[key]) this.syncCrop(key)
      else if (w.furnaces[key]) this.syncFurnace(key)
      else this.waiting.delete(key)
    }
  }

  use(hit) {
    const { w, world } = this
    const stack = w.pack[w.slot]
    if (!hit || !stack) return { error: 'Aim at soil' }
    const { x, y, z, id } = hit
    if (world.get(x, y, z) !== id || y >= 255 || y <= 0) return { error: 'Cannot plant here' }
    if (stack.id === 79) {
      if (id !== 1 && id !== 2 && id !== 29) return { error: 'Use the hoe on grass or dirt' }
      if (world.get(x, y + 1, z) !== 0) return { error: 'Clear the ground first' }
      if (!world.set(x, y, z, 80)) return { error: 'Cannot till here' }
      const broken = ++stack.wear >= durability(stack.id)
      if (broken) w.pack[w.slot] = null
      syncBelt(w)
      return { id: 80, broken }
    }
    if (stack.id !== 78 || id !== 80) return { error: 'Use a hoe on grass or dirt first' }
    if (world.get(x, y + 1, z) !== 0) return { error: 'Clear the ground first' }
    const duration = watered(world.get, x, y, z) ? 30 : 60
    if (!world.set(x, y + 1, z, 81)) return { error: 'Cannot plant here' }
    const key = chestKey({ x, y: y + 1, z })
    w.crops[key] = { planted: w.clock, duration }
    this.syncCrop(key)
    spend(w)
    return { id: 81, duration }
  }

  prompt(hit, selected) {
    const { id } = hit
    if (isCrop(id)) {
      const plant = this.w.crops[chestKey(hit)]
      if (!plant) return ''
      if (id === 84) return 'Use · Harvest wheat'
      const seconds = Math.ceil(plant.planted + plant.duration - this.w.clock)
      return (plant.duration === 30 ? 'Watered wheat' : 'Wheat') + ' · ' + seconds + 's'
    }
    if (id === 62 || id === 85) {
      const state = furnaceState(this.w, chestKey(hit))
      if (state?.ready) return 'Furnace · ' + state.ready + ' ready'
      if (state) return 'Furnace · ' + Math.ceil(state.remaining) + 's'
    }
    if (id === 80) return selected === 78 ? 'Use · Plant wheat' : 'Farmland · Select wheat seeds'
    if (id === 25) return 'Break · Wheat seeds'
    if (id === 1 || id === 2 || id === 29) {
      if (selected === 79) return 'Use · Till soil'
      if (selected === 78) return 'Use a wooden hoe first'
    }
    return ''
  }
}
