import { SECONDS } from './furnace.js'

// An optional starter farm beside the lake on seed 12345. Use ordinary
// saved edits so harvesting and building here work just like any other plot.
export function buildFarm(w, put) {
  w.player = { x: 1.5, y: 64, z: -2.45, yaw: 0, pitch: -0.36, flying: false }
  w.clock = 60
  for (let x = -4; x <= 6; x++)
    for (let z = -11; z <= -4; z++) {
      for (let y = 63; y < 72; y++) put(x, y, z, 0)
      const edge = x === -4 || x === 6 || z === -11 || z === -4
      for (let y = 58; y < 62; y++) put(x, y, z, edge ? 8 : 2)
      put(x, 62, z, edge ? 4 : 9)
    }
  // Leave two plots clear for planting. The east side is ready to harvest.
  for (let x = -3; x <= 3; x++)
    for (let z = -10; z <= -5; z++) {
      if (!x) {
        put(x, 62, z, 6)
        continue
      }
      put(x, 62, z, 80)
      if (x === 3 && z >= -6) continue
      const age = x > 0 || z <= -9 ? 40 : 4 + 10 * (-x - 1)
      put(x, 63, z, 81 + Math.min(3, Math.floor(age / 10)))
      w.crops[[x, 63, z].join(',')] = { planted: w.clock - age, duration: 30 }
    }
  // Workbench, lit furnace, chest, hay and lamps along the paths.
  for (const [x, z, id] of [
    [5, -5, 61],
    [5, -6, 85],
    [5, -7, 63],
    [5, -10, 44],
    [5, -9, 44],
    [-4, -5, 44],
    [-4, -6, 44],
    [-4, -7, 44]
  ]) {
    put(x, 63, z, id)
  }
  put(-4, 64, -6, 44)
  put(5, 64, -10, 44)
  for (const [x, z] of [
    [-4, -10],
    [4, -10],
    [-3, -4],
    [6, -4]
  ]) {
    put(x, 63, z, 4)
    put(x, 64, z, 32)
  }
  for (const [x, z] of [
    [-2, -4],
    [-1, -4],
    [3, -4],
    [4, -4]
  ]) {
    put(x, 62, z, 1)
    put(x, 63, z, x % 2 ? 23 : 24)
  }
  // Pier and approach from the hillside.
  for (let z = -15; z <= -12; z++)
    for (let x = -1; x <= 1; x++) {
      put(x, 62, z, 9)
      if (z === -15 && x) for (let y = 56; y <= 63; y++) put(x, y, z, 4)
    }
  for (let x = -1; x <= 2; x++) put(x, 62, -4, 9)
  for (let x = -1; x <= 2; x++) put(x, 63, -3, 9)
  for (let z = -11; z <= -6; z++) {
    put(7, 62, z, 1)
    put(7, 63, z, Math.abs(z) % 3 ? 25 : 23)
  }
  // One ingot is ready to collect. Seven more will follow.
  const stack = (id, count = 1) => ({ id, count, wear: 0 })
  w.pack.splice(
    0,
    9,
    stack(79),
    stack(78, 8),
    stack(71),
    stack(74),
    stack(15, 8),
    stack(66, 2),
    stack(9, 12),
    null,
    stack(76, 3)
  )
  w.chests['5,63,-7'] = [
    stack(44, 4),
    stack(4, 8),
    stack(7, 8),
    stack(8, 16),
    stack(32, 2),
    ...Array(22).fill(null)
  ]
  w.furnaces['5,63,-6'] = { id: 67, count: 8, finish: w.clock + 7 * SECONDS }
}
