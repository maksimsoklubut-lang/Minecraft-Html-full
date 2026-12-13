import { buildFarm } from './farm.js'
import { isCrop, isPlant } from './blocks.js'
import { generate, surface } from './terrain.js'

const key = (x, z) => (x >> 4) + ',' + (z >> 4)
const index = (x, y, z) => y * 256 + (z & 15) * 16 + (x & 15)
const safeFloor = (id) => id !== 0 && id !== 6 && id !== 26 && !isPlant(id)

// Before the streaming world exists, read only the chunks touched by the
// spawn search. A saved zero is just as significant as a placed block.
function preview(record) {
  const chunks = new Map()
  function get(x, y, z) {
    if (y >= 256) return 0
    const k = key(x, z)
    const i = index(x, y, z)
    const edit = record.edits[k]?.[i]
    if (edit !== undefined) return edit
    if (!chunks.has(k)) chunks.set(k, generate(record.seed, x >> 4, z >> 4, record.flat))
    return chunks.get(k)[i]
  }
  function put(x, y, z, id) {
    if (get(x, y, z) === id) return
    const changes = (record.edits[key(x, z)] ??= {})
    changes[index(x, y, z)] = id
  }
  const ground = (x, z) => surface(record.seed, x, z, record.flat)
  return { get, put, ground }
}

export function safeSpawn(record) {
  const { get, put, ground } = preview(record)
  const pitch = record.mode === 'survival' ? -0.26 : -0.19
  const pose = (x, y, z) => ({ x: x + 0.5, y: y + 1, z: z + 0.5, pitch })
  const free = (x, y, z) => safeFloor(get(x, y, z)) && !get(x, y + 1, z) && !get(x, y + 2, z)

  // Prefer unobstructed terrain to the roofs of player-built structures.
  for (let r = 0; r <= 8; r++) {
    for (let x = -r; x <= r; x++) {
      for (let z = -r; z <= r; z++) {
        if (Math.max(Math.abs(x), Math.abs(z)) !== r) continue
        const y = ground(x, z)
        if (free(x, y, z)) return pose(x, y, z)
      }
    }
  }

  // Also consider filled or excavated ground. Never tunnel through the
  // surface to pick a cave just because there are two empty cells there.
  const passable = (id) => !id || isPlant(id)
  for (let x = -8; x <= 8; x++) {
    for (let z = -8; z <= 8; z++) {
      let y = ground(x, z)
      while (y > 0 && !get(x, y, z)) y--
      for (; y <= 255; y++) {
        if (safeFloor(get(x, y, z)) && passable(get(x, y + 1, z)) && passable(get(x, y + 2, z)))
          return pose(x, y, z)
      }
    }
  }

  // In a flooded area clear only water. Keep crops and their soil, as
  // well as placed workstations with contents, intact on respawn.
  const clearable = (id) => passable(id) || id === 6
  let y = ground(0, 0)
  while (
    y < 255 &&
    (isCrop(get(0, y, 0)) || !clearable(get(0, y + 1, 0)) || !clearable(get(0, y + 2, 0)))
  )
    y++
  if (!safeFloor(get(0, y, 0))) put(0, y, 0, 1)
  for (let h = 1; h <= 2; h++) if (get(0, y + h, 0) === 6) put(0, y + h, 0, 0)
  return pose(0, y, 0)
}

// Call once on creation. These are ordinary editable blocks, so a harvested
// trunk or bale stays gone when the player dies or reloads a save.
export function prepareStart(record, farm = false) {
  if (record.mode !== 'survival') return
  const { get, put, ground } = preview(record)

  function oak(x, z, height) {
    const y = ground(x, z)
    for (let h = 1; h <= height; h++) put(x, y + h, z, 4)
    const crown = Math.min(x, -3)
    if (crown !== x) put(crown, y + height - 2, z, 4)
    for (let h = height - 2; h <= height + 1; h++) {
      const r = h >= height ? 1 : 2
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          // Round off the corners and keep the path to the lake open.
          if (crown + dx > -2 || dx * dx + dz * dz > (h > height ? 1 : r * r + 1)) continue
          if (!get(crown + dx, y + h, z + dz)) put(crown + dx, y + h, z + dz, 5)
        }
      }
    }
  }

  oak(-2, -4, 6)
  oak(-6, -5, 5)
  oak(-5, 2, 5)
  for (const [x, z, count] of [
    [2, -4, 2],
    [3, -4, 1],
    [3, -5, 1]
  ]) {
    for (let h = 1; h <= count; h++) put(x, ground(x, z) + h, z, 44)
  }
  if (farm) buildFarm(record, put)
}
