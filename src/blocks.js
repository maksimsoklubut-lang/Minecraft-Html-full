import { asset } from './files.js'
// Stable IDs for generator, renderer and saves. tools/assets.py also reads this
// list as JSON. Columns are name, sound family, top, optional side and bottom.
// prettier-ignore
const tiles = [
  ["Air", "stone", null],
  ["Grass Block", "grass", "grass_top", "grass_side", "dirt"],
  ["Dirt", "gravel", "dirt"],
  ["Stone", "stone", "stone"],
  ["Oak Log", "wood", "log_oak_top", "log_oak"],
  ["Oak Leaves", "grass", "leaves_oak"],
  ["Water", "water", "water_still"],
  ["Sand", "sand", "sand"],
  ["Cobblestone", "stone", "cobblestone"],
  ["Oak Planks", "wood", "planks_oak"],
  ["Glass", "glass", "glass"],
  ["Bricks", "stone", "brick"],
  ["Snow", "snow", "snow"],
  ["Gravel", "gravel", "gravel"],
  ["Coal Ore", "stone", "coal_ore"],
  ["Iron Ore", "stone", "iron_ore"],
  ["Gold Ore", "stone", "gold_ore"],
  ["Diamond Ore", "stone", "diamond_ore"],
  ["Bedrock", "stone", "bedrock"],
  ["Birch Log", "wood", "log_birch_top", "log_birch"],
  ["Birch Leaves", "grass", "leaves_birch"],
  ["Spruce Log", "wood", "log_spruce_top", "log_spruce"],
  ["Spruce Leaves", "grass", "leaves_spruce"],
  ["Poppy", "grass", "flower_rose"],
  ["Dandelion", "grass", "flower_dandelion"],
  ["Tall Grass", "grass", "tallgrass"],
  ["Cactus", "grass", "cactus_top", "cactus_side", "cactus_bottom"],
  ["Clay", "gravel", "clay"],
  ["Sandstone", "stone", "sandstone_top", "sandstone_normal", "sandstone_bottom"],
  ["Snowy Grass", "snow", "snow", "grass_side_snowed", "dirt"],
  ["Red Mushroom", "grass", "mushroom_red"],
  ["Bookshelf", "wood", "planks_oak", "bookshelf"],
  ["Lamp", "glass", "redstone_lamp_on"],
  ["Stone Bricks", "stone", "stonebrick"],
  ["Mossy Stone Bricks", "stone", "stonebrick_mossy"],
  ["Birch Planks", "wood", "planks_birch"],
  ["Spruce Planks", "wood", "planks_spruce"],
  ["Obsidian", "stone", "obsidian"],
  ["Quartz Block", "stone", "quartz_block_top", "quartz_block_side", "quartz_block_bottom"],
  ["Iron Block", "stone", "iron_block"],
  ["Gold Block", "stone", "gold_block"],
  ["Diamond Block", "stone", "diamond_block"],
  ["Emerald Block", "stone", "emerald_block"],
  ["Glowstone", "glass", "glowstone"],
  ["Hay Bale", "grass", "hay_block_top", "hay_block_side"],
  ["White Wool", "cloth", "wool_colored_white"],
  ["Light Gray Wool", "cloth", "wool_colored_silver"],
  ["Gray Wool", "cloth", "wool_colored_gray"],
  ["Black Wool", "cloth", "wool_colored_black"],
  ["Brown Wool", "cloth", "wool_colored_brown"],
  ["Red Wool", "cloth", "wool_colored_red"],
  ["Orange Wool", "cloth", "wool_colored_orange"],
  ["Yellow Wool", "cloth", "wool_colored_yellow"],
  ["Lime Wool", "cloth", "wool_colored_lime"],
  ["Green Wool", "cloth", "wool_colored_green"],
  ["Cyan Wool", "cloth", "wool_colored_cyan"],
  ["Light Blue Wool", "cloth", "wool_colored_light_blue"],
  ["Blue Wool", "cloth", "wool_colored_blue"],
  ["Purple Wool", "cloth", "wool_colored_purple"],
  ["Magenta Wool", "cloth", "wool_colored_magenta"],
  ["Pink Wool", "cloth", "wool_colored_pink"],
  ["Crafting Table", "wood", "crafting_table_top", "crafting_table_front", "planks_oak"],
  ["Furnace", "stone", "furnace_top", "furnace_front_off"],
  ["Chest", "wood", "chest_top", "chest_front", "chest_bottom"]
]

// Inventory-only sprites start at ID 64. Keep these in saved item order.
// prettier-ignore
const items = [
  ["Stick", "stick"],
  ["Apple", "apple"],
  ["Coal", "coal"],
  ["Iron Ingot", "iron_ingot"],
  ["Gold Ingot", "gold_ingot"],
  ["Diamond", "diamond"],
  ["Wooden Pickaxe", "wood_pickaxe"],
  ["Stone Pickaxe", "stone_pickaxe"],
  ["Iron Pickaxe", "iron_pickaxe"],
  ["Wooden Axe", "wood_axe"],
  ["Stone Axe", "stone_axe"],
  ["Iron Axe", "iron_axe"],
  ["Bread", "bread"],
  ["Wheat", "wheat"],
  ["Wheat Seeds", "seeds_wheat"],
  ["Wooden Hoe", "wood_hoe"]
]

// Internal block states start at ID 80. Each adds one texture in row 11.
// Numeric faces reuse an existing atlas tile, e.g. dirt or the furnace top.
// prettier-ignore
const states = [
  ["Farmland", "gravel", "farmland_wet", 2, 2],
  ["Wheat", "grass", "wheat_stage_0"],
  ["Wheat", "grass", "wheat_stage_2"],
  ["Wheat", "grass", "wheat_stage_5"],
  ["Wheat", "grass", "wheat_stage_7"],
  ["Burning Furnace", "stone", 62, "furnace_front_on", 62]
]

export const isCrop = (id) => id >= 81 && id <= 84
export const isPlant = (id) => (id >= 23 && id <= 25) || id === 30 || isCrop(id)

export const blocks = tiles.map(([name, sound, , side, bottom], id) => ({
  name,
  sound,
  top: id,
  side: side ? 64 + id : id,
  // Atlas slots 160–191 are reserved for items and internal states.
  bottom: bottom ? 128 + id + (id >= 32 ? 32 : 0) : id
}))
items.forEach(([name], index) => {
  const tile = 160 + index
  blocks.push({ name, item: true, top: tile, side: tile, bottom: tile })
})
states.forEach(([name, sound, top, side = top, bottom = top], index) => {
  const face = (tile) => (typeof tile === 'string' ? 176 + index : tile)
  blocks.push({ name, sound, internal: true, top: face(top), side: face(side), bottom: face(bottom) })
})

// The same module is imported inside generation workers, without a document.
export const atlas = typeof document === 'undefined' ? null : new Image()
if (atlas) atlas.src = asset('atlas.png')
export const atlasReady = atlas?.decode()

const thumbnails = new Map()

function drawIcon(id) {
  const block = blocks[id]
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingEnabled = false

  function face(index, brightness, ...transform) {
    ctx.setTransform(...transform)
    ctx.drawImage(atlas, (index % 16) * 16, (index >> 4) * 16, 16, 16, 0, 0, 16, 16)
    if (brightness < 1) {
      ctx.globalCompositeOperation = 'source-atop'
      ctx.fillStyle = `rgba(0,0,0,${1 - brightness})`
      ctx.fillRect(0, 0, 16, 16)
      ctx.globalCompositeOperation = 'source-over'
    }
  }

  if (block.item || isPlant(id)) {
    face(block.side, 1, 4, 0, 0, 4, 0, 0)
  } else {
    face(block.top, 1, 1.75, 0.875, -1.75, 0.875, 32, 2)
    face(block.side, 0.86, 1.75, 0.875, 0, 2, 4, 16)
    face(block.side, 0.65, 1.75, -0.875, 0, 2, 32, 30)
  }
  thumbnails.set(id, canvas)
  return canvas
}

// Reuse the shaded thumbnail but return a separate DOM node for each slot.
export function icon(id) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  canvas.setAttribute('aria-label', blocks[id].name)
  const paint = () => canvas.getContext('2d').drawImage(thumbnails.get(id) || drawIcon(id), 0, 0)
  if (atlas.complete && atlas.naturalWidth) paint()
  else atlasReady.then(paint)
  return canvas
}
