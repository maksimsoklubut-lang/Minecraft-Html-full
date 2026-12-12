import { $, modal, stackAt } from './menu.js'
import { blocks, icon } from './blocks.js'
import { amount, canCraft, craft, recipes } from './items.js'
import { moveStack, syncBelt } from './survival.js'

const titles = { hand: 'Inventory', table: 'Crafting Table', furnace: 'Furnace', chest: 'Chest' }

// Choose the most useful material variant for each recipe. When more
// than one fuel or wood type is available the player can choose which to spend.
function candidates(pack, station) {
  const groups = new Map()
  for (const recipe of recipes) {
    if (recipe.station !== station && !(station === 'table' && recipe.station === 'hand')) continue
    const key = recipe.output + 'x' + recipe.count
    if (!groups.has(key)) groups.set(key, [])
    const score =
      recipe.inputs.reduce((n, [id, qty]) => n + Math.min(1, amount(pack, id) / qty), 0) /
      recipe.inputs.length
    groups.get(key).push({ recipe, score, ready: canCraft(pack, recipe) })
  }
  const sort = (a, b) => Number(b.ready) - Number(a.ready) || b.score - a.score
  return [...groups.values()].map((group) => group.sort(sort)).sort((a, b) => sort(a[0], b[0]))
}

export function workshop(w, station, chest, done) {
  const pack = w.pack
  let selected = null
  const chosen = new Map()
  modal(
    titles[station],
    `
    <div class="store">
      <section class="storage">
        <div class="label-line"><span>Backpack</span><label>Split stack <input type="checkbox" id="split"></label></div>
        <div class="slots" id="packGrid"></div>
        <div class="label-line">Hotbar</div>
        <div class="slots" id="survivalBelt"></div>
        <p id="pickNote" role="status"></p>
      </section>
      <section class="outputs">
        ${
          chest
            ? '<div class="label-line">Chest storage</div><div class="slots" id="chestGrid"></div>'
            : '<input type="search" id="recipeSearch" placeholder="Search recipes" aria-label="Search recipes"><div id="recipes"></div>'
        }
      </section>
    </div>
    <div class="store-actions"><p id="craftNote" role="status"></p><button id="back" class="btn green">Done</button></div>`,
    done
  )
  $('panel').classList.add('workshop')
  $('craftNote').textContent = chest
    ? 'Move a stack between the chest and your backpack.'
    : station === 'furnace'
      ? 'Choose a fuel and smelt instantly.'
      : station === 'table'
        ? 'Select a recipe to craft it.'
        : 'Place and use a crafting table for tools.'

  function click(bag, i) {
    const moving = !!selected
    if (selected) {
      const [from, j] = selected
      moveStack(from, j, bag, i, $('split').checked)
      if (bag === pack && i < 9) w.slot = i
      selected = null
      $('split').checked = false
    } else {
      if (bag[i]) selected = [bag, i]
      if (bag === pack && i < 9) w.slot = i
    }
    refresh(moving)
  }
  function grid(el, bag, start, end) {
    for (let i = start; i < end; i++) {
      const b = stackAt(el, i - start, bag[i])
      const active = selected?.[0] === bag && selected[1] === i
      b.classList.toggle('selected', active)
      b.classList.toggle('current', !active && bag === pack && i === w.slot)
      b.onclick = () => click(bag, i)
    }
  }
  function showRecipes() {
    const list = $('recipes')
    const scroll = list.scrollTop
    list.replaceChildren()
    const term = $('recipeSearch').value.toLowerCase().trim()
    for (const variants of candidates(pack, station)) {
      const key = variants[0].recipe.output + 'x' + variants[0].recipe.count
      const choice = chosen.get(key) ?? 0
      const { recipe: r, ready } = variants[choice]
      const name = blocks[r.output].name
      if (!name.toLowerCase().includes(term)) continue
      const entry = document.createElement('div')
      entry.className = 'recipe-entry'
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'recipe' + (ready ? ' ready' : '')
      button.dataset.item = r.output
      button.disabled = !ready
      button.append(icon(r.output))
      const label = document.createElement('span')
      label.textContent = name + (r.count > 1 ? ' × ' + r.count : '')
      const needs = document.createElement('small')
      r.inputs.forEach(([id, n], i) => {
        if (i) needs.append(' + ')
        const ingredient = document.createElement('span')
        if (amount(pack, id) >= n) ingredient.className = 'enough'
        ingredient.textContent = n + ' × ' + blocks[id].name
        needs.append(ingredient)
      })
      label.append(needs)
      button.append(label)
      button.onclick = () => {
        if (!craft(pack, r)) return
        selected = null
        const index = pack.findIndex((item) => item?.id === r.output)
        if (index >= 0 && index < 9) w.slot = index
        $('craftNote').textContent =
          (station === 'furnace' ? 'Smelted ' : 'Crafted ') + r.count + ' × ' + name
        chosen.clear()
        refresh()
      }
      entry.append(button)
      if (variants.length > 1) {
        const cycle = document.createElement('button')
        cycle.className = 'variants'
        cycle.title = 'Change ingredients'
        cycle.setAttribute('aria-label', 'Change ingredients for ' + name)
        cycle.textContent = choice + 1 + '/' + variants.length + ' ›'
        cycle.onclick = () => {
          chosen.set(key, (choice + 1) % variants.length)
          showRecipes()
        }
        entry.append(cycle)
      }
      list.append(entry)
    }
    if (!list.childElementCount) list.innerHTML = '<p>No matching recipes here.</p>'
    list.scrollTop = scroll
  }
  function refresh(updateRecipes = true) {
    syncBelt(w)
    grid($('packGrid'), pack, 9, 36)
    grid($('survivalBelt'), pack, 0, 9)
    const source = selected && selected[0][selected[1]]
    $('pickNote').textContent = source
      ? blocks[source.id].name + ' · Select a destination'
      : 'Select a stack, then a destination.'
    if (chest) grid($('chestGrid'), chest, 0, 27)
    else if (updateRecipes) showRecipes()
  }
  if (!chest) $('recipeSearch').oninput = showRecipes
  refresh()
}
