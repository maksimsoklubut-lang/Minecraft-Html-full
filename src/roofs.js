import { isPlant } from './blocks.js'

// Keep the cache on the loaded chunk so moving out of range releases it.
// Each column is scanned only on demand. A height of 256 means a block at
// the build limit, zero means empty, and -1 marks an unknown column.
export function roofAt(chunks, x, z) {
  const c = chunks.get(Math.floor(x / 16) + ',' + Math.floor(z / 16))
  if (!c?.data) return Infinity
  const heights = (c.roofs ??= new Int16Array(256).fill(-1))
  const column = (z & 15) * 16 + (x & 15)
  let height = heights[column]
  if (height >= 0) return height
  height = (c.ceiling ?? 255) + 1
  while (height > 0) {
    const id = c.data[(height - 1) * 256 + column]
    if (id && !isPlant(id)) break
    height--
  }
  heights[column] = height
  return height
}

// Placing a roof is instant. Removing the top block defers the downward
// search until precipitation reaches this column again.
export function editRoof(c, index, id) {
  if (!c.roofs) return
  const column = index & 255
  const height = c.roofs[column]
  const top = (index >> 8) + 1
  if (height < 0 || top < height) return
  if (id && !isPlant(id)) c.roofs[column] = top
  else if (top === height) c.roofs[column] = -1
}
