import { blocks } from './blocks.js'
import { cropForBlock, cropForSeed, rootAt } from './crops.js'
import { add, durability } from './items.js'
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
  constructor(w, world, weather = null) {
    this.w = w
    this.world = world
    this.weather = weather
    this.dry = new Set()
    this.waterIn = 0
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
    if (deadline === undefined) {
      this.waiting.delete(key)
      this.dry.delete(key)
    } else {
      this.waiting.set(key, deadline)
      this.next = Math.min(this.next, deadline)
    }
  }

  syncCrop(key) {
    const { planted, duration, seed = 78 } = this.w.crops[key]
    const step = duration / 3
    let stage = 0
    while (stage < 3 && planted + step * (stage + 1) <= this.w.clock) stage++
    this.write(key, cropForSeed(seed).first + stage)
    if (stage < 3 && duration === 60) this.dry.add(key)
    else this.dry.delete(key)
    this.schedule(key, stage < 3 ? planted + step * (stage + 1) : undefined)
  }

  // Watch only unfinished dry plots, in small batches. Roof lookups
  // never load terrain. A field left behind can catch rain on return.
  waterCrops(seconds) {
    if (!this.dry.size || !this.weather?.canWater) return
    this.waterIn -= seconds
    if (this.waterIn > 0) return
    this.waterIn = 0.25
    this.plots ??= this.dry.values()
    for (let i = 0; i < 64; i++) {
      const { value: key, done } = this.plots.next()
      if (done) {
        this.plots = null
        break
      }
      const plant = this.w.crops[key]
      if (!plant) {
        this.schedule(key)
        continue
      }
      if (this.w.clock >= plant.planted + plant.duration) continue
      const [x, y, z] = key.split(',').map(Number)
      if (!this.weather.waters(x, y, z)) continue
      // Halve remaining time, maintaining the exact growth fraction.
      plant.planted = (this.w.clock + plant.planted) / 2
      plant.duration = 30
      this.syncCrop(key)
    }
  }

  syncFurnace(key) {
    const burning = furnaceState(this.w, key)?.pending > 0
    this.write(key, burning ? 85 : 62)
    this.schedule(key, burning ? this.w.furnaces[key].finish : undefined)
  }

  advance(seconds) {
    const w = this.w
    w.clock += seconds
    this.waterCrops(seconds)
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
      const next = w.pack.slice()
      const broken = stack.wear + 1 >= durability(stack.id)
      next[w.slot] = broken ? null : { ...stack, wear: stack.wear + 1 }
      const found = rootAt(w.seed, hit)
      if (found && add(next, found))
        return { error: 'Make room for a ' + blocks[found].name.toLowerCase() }
      if (!world.set(x, y, z, 80)) return { error: 'Cannot till here' }
      w.pack = next
      syncBelt(w)
      return { id: 80, broken, found }
    }
    const crop = cropForSeed(stack.id)
    if (!crop || id !== 80) return { error: 'Use a hoe on grass or dirt first' }
    if (world.get(x, y + 1, z) !== 0) return { error: 'Clear the ground first' }
    const duration = this.weather?.waters(x, y + 1, z) || watered(world.get, x, y, z) ? 30 : 60
    if (!world.set(x, y + 1, z, crop.first)) return { error: 'Cannot plant here' }
    const key = chestKey({ x, y: y + 1, z })
    w.crops[key] = { planted: w.clock, duration }
    if (crop.seed !== 78) w.crops[key].seed = crop.seed
    this.syncCrop(key)
    spend(w)
    return { id: crop.first, duration }
  }

  prompt(hit, selected) {
    const { id } = hit
    const crop = cropForBlock(id)
    if (crop) {
      const plant = this.w.crops[chestKey(hit)]
      if (!plant) return ''
      if (id === crop.ripe) return 'Use · Harvest ' + crop.name
      const seconds = Math.ceil(plant.planted + plant.duration - this.w.clock)
      return (plant.duration === 30 ? 'Watered ' + crop.name : blocks[id].name) + ' · ' + seconds + 's'
    }
    if (id === 62 || id === 85) {
      const state = furnaceState(this.w, chestKey(hit))
      if (state?.ready) return 'Furnace · ' + state.ready + ' ready'
      if (state) return 'Furnace · ' + Math.ceil(state.remaining) + 's'
    }
    if (id === 80) {
      const seed = cropForSeed(selected)
      return seed ? 'Use · Plant ' + seed.name : 'Farmland · Select seeds or vegetables'
    }
    if (id === 25) return 'Break · Wheat seeds'
    if (id === 1 || id === 2 || id === 29) {
      if (selected === 79) {
        const found = rootAt(this.w.seed, hit)
        return found ? 'Use · Dig up ' + blocks[found].name.toLowerCase() : 'Use · Till soil'
      }
      if (selected === 78) return 'Use a wooden hoe first'
    }
    return ''
  }
}
