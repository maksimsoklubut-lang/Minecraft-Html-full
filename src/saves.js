import { isCrop, isInventoryItem } from './blocks.js'
import { cropForBlock } from './crops.js'
import { DROP_LIMIT, PACK_LIMIT } from './loot.js'
import { durability } from './items.js'
import { validFurnace } from './furnace.js'
import { weatherModes, weatherPeriod } from './weather.js'

// The world picker only reads the small metadata store. Both stores always
// change together so a failed save can't leave a broken entry in the picker.
let connection

function openDatabase() {
  if (!connection) {
    connection = new Promise((resolve, reject) => {
      const request = indexedDB.open('mossvale-worlds', 1)
      request.onupgradeneeded = () => {
        request.result.createObjectStore('worlds', { keyPath: 'id' })
        request.result.createObjectStore('metadata', { keyPath: 'id' })
      }
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const db = request.result
        db.onclose = () => {
          connection = undefined
        }
        db.onversionchange = () => {
          db.close()
          connection = undefined
        }
        resolve(db)
      }
    }).catch((error) => {
      connection = undefined
      throw error
    })
  }
  return connection
}

async function transaction(stores, mode, run) {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode)
    tx.onabort = () => reject(tx.error || new Error('World storage is unavailable.'))
    try {
      const request = run(tx)
      tx.oncomplete = () => resolve(request.result)
    } catch (error) {
      tx.abort()
      reject(error)
    }
  })
}

export async function listWorlds() {
  const worlds = await transaction('metadata', 'readonly', (tx) => tx.objectStore('metadata').getAll())
  // Existing worlds predate the mode selector. No IndexedDB migration needed.
  for (const world of worlds) world.mode ??= 'creative'
  return worlds.sort((a, b) => b.updated - a.updated)
}

export async function loadWorld(id) {
  const world = await transaction('worlds', 'readonly', (tx) => tx.objectStore('worlds').get(id))
  if (world) world.mode ??= 'creative'
  return world
}

export async function saveWorld(record) {
  const updated = Date.now()
  const { id, name, seed, flat, mode = 'creative' } = record
  let saved
  await transaction(['worlds', 'metadata'], 'readwrite', (tx) => {
    // Read the clock and its mutable crop and furnace tables together,
    // after any wait for the database connection.
    saved = { ...record, mode, updated }
    tx.objectStore('metadata').put({ id, name, seed, flat, mode, updated })
    return tx.objectStore('worlds').put(saved)
  })
  return saved
}

export async function deleteWorld(id) {
  await transaction(['worlds', 'metadata'], 'readwrite', (tx) => {
    tx.objectStore('metadata').delete(id)
    return tx.objectStore('worlds').delete(id)
  })
}

function plain(value) {
  if (!value || typeof value !== 'object') return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

function integer(n, low, high) {
  return Number.isInteger(n) && n >= low && n <= high
}

function check(valid, field) {
  if (!valid) throw new Error(`Invalid world file. Check the ${field}.`)
}

// Reject aliases such as "01" and "-0", as well as object prototype keys.
function coordinate(text) {
  const number = Number(text)
  return Number.isSafeInteger(number * 16) && Number.isInteger(number) && String(number) === text
}

function position(key, field) {
  const pos = key.split(',')
  check(pos.length === 3 && pos.every(coordinate) && integer(+pos[1], 0, 255), field)
  return pos.map(Number)
}

function editedBlock(edits, x, y, z) {
  const chunk = Math.floor(x / 16) + ',' + Math.floor(z / 16)
  return edits[chunk]?.[y * 256 + (z & 15) * 16 + (x & 15)]
}

function stack(item) {
  check(plain(item), 'inventory slot')
  const { id, count, wear } = item
  check(isInventoryItem(id), 'item ID')
  const maxUses = durability(id)
  check(integer(count, 1, maxUses ? 1 : 64), 'stack size')
  check(integer(wear, 0, maxUses ? maxUses - 1 : 0), 'item wear')
  return { id, count, wear }
}

function inventory(items, size) {
  check(Array.isArray(items) && items.length === size, 'inventory size')
  return Array.from(items, (item) => (item === null ? null : stack(item)))
}

function lootPosition(entry) {
  check(plain(entry), 'loot entry')
  const { x, y, z } = entry
  check(
    [x, z].every((n) => Number.isFinite(n) && Math.abs(n) < 2 ** 31) &&
      Number.isFinite(y) &&
      y >= 0 &&
      y <= 300,
    'loot position'
  )
  return { x, y, z }
}

function survivalData(record, edits) {
  const pack = inventory(record.pack, 36)
  check(
    record.hotbar.every((id, i) => id === (pack[i]?.id ?? 0)),
    'hotbar and inventory alignment'
  )

  check(plain(record.vitals), 'player vitals')
  const { health, hunger, air } = record.vitals
  check(Number.isFinite(health) && health >= 0 && health <= 20, 'health')
  check(Number.isFinite(hunger) && hunger >= 0 && hunger <= 20, 'hunger')
  check(Number.isFinite(air) && air >= 0 && air <= 10, 'air')

  check(plain(record.chests), 'chest data')
  const chests = {}
  for (const key of Object.keys(record.chests)) {
    position(key, 'chest position')
    chests[key] = inventory(record.chests[key], 27)
  }
  const data = { pack, vitals: { health, hunger, air }, chests }
  const { keepInventory, drops, lostPacks } = record
  if (keepInventory !== undefined) {
    check(typeof keepInventory === 'boolean', 'keep inventory setting')
    data.keepInventory = keepInventory
  }
  if (drops !== undefined) {
    check(Array.isArray(drops) && drops.length <= DROP_LIMIT, 'dropped items')
    data.drops = Array.from(drops, (drop) => {
      const location = lootPosition(drop)
      const { delay } = drop
      check(Number.isFinite(delay) && delay >= 0 && delay <= 2, 'pickup delay')
      return { ...location, ...stack(drop), delay }
    })
  }
  if (lostPacks !== undefined) {
    check(Array.isArray(lostPacks) && lostPacks.length <= PACK_LIMIT, 'lost packs')
    data.lostPacks = Array.from(lostPacks, (bag) => {
      const location = lootPosition(bag)
      const { items } = bag
      check(Array.isArray(items) && integer(items.length, 1, 36), 'lost pack contents')
      return { ...location, items: Array.from(items, stack) }
    })
  }
  const { peakY } = record
  if (peakY !== undefined) {
    check(peakY === null || (Number.isFinite(peakY) && peakY >= 0 && peakY <= 300), 'fall height')
    data.peakY = peakY
  }
  // Keep old Survival exports unchanged. New timers count active game time.
  const { clock, crops, furnaces } = record
  if (clock !== undefined || crops !== undefined || furnaces !== undefined) {
    check(Number.isFinite(clock) && clock >= 0, 'game clock')
    data.clock = clock
  }
  if (crops !== undefined) {
    check(plain(crops), 'crop data')
    data.crops = {}
    for (const key of Object.keys(crops)) {
      const [x, y, z] = position(key, 'crop position')
      const crop = cropForBlock(editedBlock(edits, x, y, z))
      check(crop, 'crop block')
      check(y > 0 && editedBlock(edits, x, y - 1, z) === 80, 'farmland')
      check(plain(crops[key]), 'crop data')
      const { planted, duration, seed } = crops[key]
      // Older wheat timers did not include a seed. Keep their shape on export.
      check((seed === undefined ? 78 : seed) === crop.seed, 'crop seed')
      check(Number.isFinite(planted) && planted >= 0 && planted <= clock, 'planting time')
      check(duration === 30 || duration === 60, 'growth duration')
      data.crops[key] = { planted, duration }
      if (seed !== undefined) data.crops[key].seed = seed
    }
  }
  if (furnaces !== undefined) {
    check(plain(furnaces), 'furnace data')
    data.furnaces = {}
    for (const key of Object.keys(furnaces)) {
      const [x, y, z] = position(key, 'furnace position')
      const block = editedBlock(edits, x, y, z)
      check(block === 62 || block === 85, 'furnace block')
      check(plain(furnaces[key]) && validFurnace(furnaces[key], clock), 'furnace contents')
      const { id, count, finish } = furnaces[key]
      data.furnaces[key] = { id, count, finish }
    }
  }
  return data
}

// Imported JSON is untrusted. Keep only the fields used by the game and build
// new dictionaries so subsequent edits won't mutate the original world.
export function validateWorld(record) {
  check(plain(record), 'file format')
  const { id, name, seed, flat, updated, time, slot, hotbar } = record
  const mode = record.mode === undefined ? 'creative' : record.mode
  check(mode === 'creative' || mode === 'survival', 'game mode')
  check(typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id), 'world ID')
  check(typeof name === 'string' && name.trim() && name.length <= 128, 'world name')
  check(integer(seed, -2147483648, 2147483647), 'seed')
  check(typeof flat === 'boolean', 'world type')
  check(integer(updated, 0, 8640000000000000), 'save date')
  check(Number.isFinite(time) && time >= 0 && time <= 1, 'time of day')
  check(integer(slot, 0, 8), 'selected slot')
  check(Array.isArray(hotbar) && hotbar.length === 9, 'hotbar size')
  for (const item of hotbar) {
    check(
      mode === 'survival' ? item === 0 || isInventoryItem(item) : integer(item, 1, 63),
      'hotbar items'
    )
  }

  let player = null
  if (record.player !== null) {
    check(plain(record.player), 'player data')
    const { x, y, z, yaw, pitch, flying } = record.player
    // Keep room for collision scans to increment past the player's position.
    check(
      [x, y, z].every((n) => Number.isFinite(n) && Math.abs(n) < 2 ** 31),
      'player position'
    )
    check(Number.isFinite(yaw) && Number.isFinite(pitch), 'camera angles')
    check(typeof flying === 'boolean', 'flight mode')
    player = { x, y, z, yaw, pitch, flying }
  }

  check(plain(record.edits), 'world edits')
  const edits = {}
  for (const key of Object.keys(record.edits)) {
    const pair = key.split(',')
    check(pair.length === 2 && pair.every(coordinate), 'chunk coordinates')
    const changes = record.edits[key]
    check(plain(changes), 'chunk edits')
    edits[key] = {}
    for (const index of Object.keys(changes)) {
      check(integer(+index, 0, 65535) && String(+index) === index, 'block position')
      const block = changes[index]
      const timed = block === 85 || isCrop(block)
      check(integer(block, 0, 63) || (mode === 'survival' && (block === 80 || timed)), 'block type')
      if (timed) {
        // A planted stalk or burning furnace cannot be restored without its timer.
        const x = pair[0] * 16 + (index & 15)
        const z = pair[1] * 16 + ((index >> 4) & 15)
        const timers = block === 85 ? record.furnaces : record.crops
        const pos = [x, index >> 8, z].join(',')
        check(plain(timers?.[pos]), 'block timer')
      }
      edits[key][index] = block
    }
  }
  const clean = {
    id,
    name: name.trim(),
    seed,
    flat,
    updated,
    player,
    time,
    hotbar: [...hotbar],
    slot,
    edits
  }
  if (record.mode !== undefined) clean.mode = mode
  if (record.weather !== undefined) {
    check(plain(record.weather), 'weather')
    const { mode, time } = record.weather
    check(weatherModes.includes(mode), 'weather mode')
    check(Number.isFinite(time) && time >= 0 && time < weatherPeriod, 'weather time')
    clean.weather = { mode, time }
  }
  if (mode === 'survival') Object.assign(clean, survivalData(record, edits))
  return clean
}
