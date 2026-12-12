import { durability } from './items.js'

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
  const saved = { ...record, mode, updated }
  await transaction(['worlds', 'metadata'], 'readwrite', (tx) => {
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

function inventory(items, size) {
  check(Array.isArray(items) && items.length === size, 'inventory size')
  return Array.from(items, (item) => {
    if (item === null) return null
    check(plain(item), 'inventory slot')
    const { id, count, wear } = item
    check(integer(id, 1, 77), 'item ID')
    const maxUses = durability(id)
    check(integer(count, 1, maxUses ? 1 : 64), 'stack size')
    check(integer(wear, 0, maxUses ? maxUses - 1 : 0), 'item wear')
    return { id, count, wear }
  })
}

function survivalData(record) {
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
    const pos = key.split(',')
    check(pos.length === 3 && pos.every(coordinate) && integer(+pos[1], 0, 255), 'chest position')
    chests[key] = inventory(record.chests[key], 27)
  }
  const data = { pack, vitals: { health, hunger, air }, chests }
  const { peakY } = record
  if (peakY !== undefined) {
    check(peakY === null || (Number.isFinite(peakY) && peakY >= 0 && peakY <= 300), 'fall height')
    data.peakY = peakY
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
    check(mode === 'survival' ? integer(item, 0, 77) : integer(item, 1, 63), 'hotbar items')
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
      check(integer(changes[index], 0, 63), 'block type')
      edits[key][index] = changes[index]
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
  if (mode === 'survival') Object.assign(clean, survivalData(record))
  return clean
}
