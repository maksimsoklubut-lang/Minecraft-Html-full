import { $, modal, stackAt } from './menu.js'
import { blocks, icon } from './blocks.js'
import { amount, canCraft, craft, recipes } from './items.js'
import { canQueue, collect, enqueue, furnaceState, SECONDS } from './furnace.js'
import { moveStack, syncBelt } from './survival.js'
import { nutrition } from './vitals.js'

const titles = { hand: 'Inventory', table: 'Crafting Table', furnace: 'Furnace', chest: 'Chest' }

// Some touch browsers omit click for a quick tap immediately after this
// panel opens or rotates. Activate once on release, leaving drags to scroll.
function recipeTaps(list) {
  let tap = null
  list.addEventListener(
    'touchstart',
    (e) => {
      const button = e.target.closest('button')
      const { clientX: x, clientY: y } = e.changedTouches[0]
      tap = button && e.touches.length === 1 ? { button, x, y } : null
    },
    { passive: true }
  )
  const cancel = () => {
    tap = null
  }
  list.addEventListener('pointercancel', cancel)
  list.addEventListener('touchcancel', cancel)
  list.addEventListener(
    'touchend',
    (e) => {
      const start = tap
      cancel()
      if (!start || !e.cancelable || e.touches.length) return
      const { clientX: x, clientY: y } = e.changedTouches[0]
      if (
        Math.hypot(x - start.x, y - start.y) > 10 ||
        !start.button.contains(document.elementFromPoint(x, y))
      )
        return
      e.preventDefault()
      start.button.click()
    },
    { passive: false }
  )
}

const furnacePanel = `
  <div id="smelter">
    <svg class="flame" viewBox="0 0 16 19" aria-hidden="true">
      <path fill="currentColor" d="M7 0h2v3h2v3h2v3h1V7h1v4h1v4h-2v2h-2v1H4v-1H2v-2H0v-5h1V7h2V5h1v4h1V6h1V4h1Z"/>
      <path fill="#ffc143" d="M7 6h2v3h2v3h1v-1h1v5h-2v2H5v-2H3v-4h2v1h1V9h1Z"/>
      <path fill="#fff1a1" d="M8 11h1v3h1v4H6v-3h1v-2h1Z"/>
    </svg>
    <div class="smelt-info">
      <div><span id="smeltName"></span><span id="smeltTime"></span></div>
      <div class="smelt-track"><i></i></div>
      <small id="smeltCount"></small>
    </div>
    <button id="collect" class="btn green" type="button" disabled><span></span>Collect</button>
  </div>`

// Choose the most useful material variant for each recipe. When more
// than one fuel or wood type is available the player can choose which to spend.
function candidates(w, station, furnaceKey) {
  const pack = w.pack
  const groups = new Map()
  for (const recipe of recipes) {
    if (recipe.station !== station && !(station === 'table' && recipe.station === 'hand')) continue
    const key = recipe.output + 'x' + recipe.count
    if (!groups.has(key)) groups.set(key, [])
    const score =
      recipe.inputs.reduce((n, [id, qty]) => n + Math.min(1, amount(pack, id) / qty), 0) /
      recipe.inputs.length
    const ready = station === 'furnace' ? canQueue(w, furnaceKey, recipe) : canCraft(pack, recipe)
    groups.get(key).push({ recipe, score, ready })
  }
  const sort = (a, b) => Number(b.ready) - Number(a.ready) || b.score - a.score
  return [...groups.values()].map((group) => group.sort(sort)).sort((a, b) => sort(a[0], b[0]))
}

export function workshop(w, station, chest, done, furnaceKey, onFurnaceChange, onDrop) {
  const pack = w.pack
  const smelting = station === 'furnace'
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
        ${smelting ? furnacePanel : ''}
        ${
          chest
            ? '<div class="label-line">Chest storage</div><div class="slots" id="chestGrid"></div>'
            : '<input type="search" id="recipeSearch" placeholder="Search recipes" aria-label="Search recipes"><div id="recipes"></div>'
        }
      </section>
    </div>
    <div class="store-actions">
      <p id="craftNote" role="status"></p>
      <div id="dropActions" role="group" aria-label="Drop items" hidden>
        <button type="button" class="btn" id="dropOne">Drop 1</button>
        <button type="button" class="btn danger" id="dropStack">Drop stack</button>
      </div>
      <button id="back" class="btn green">Done</button>
    </div>`,
    done
  )
  $('panel').classList.add('workshop')
  $('craftNote').textContent = chest
    ? 'Move a stack between the chest and your backpack.'
    : smelting
      ? 'Choose a recipe to bake or smelt.'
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
  function drop(wholeStack) {
    if (!onDrop || selected?.[0] !== pack) return
    const index = selected[1]
    const stack = pack[index]
    if (!stack) return
    const count = wholeStack ? stack.count : 1
    const error = onDrop(index, wholeStack)
    if (error) {
      $('pickNote').textContent = error
      return
    }
    if (!pack[index]) selected = null
    $('split').checked = false
    $('craftNote').textContent = 'Dropped ' + count + ' × ' + blocks[stack.id].name
    chosen.clear()
    refresh()
  }
  $('dropOne').onclick = () => drop(false)
  $('dropStack').onclick = () => drop(true)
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
    for (const variants of candidates(w, station, furnaceKey)) {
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
        if (smelting) {
          if (!enqueue(w, furnaceKey, r)) return
          onFurnaceChange?.()
          $('craftNote').textContent =
            'Queued ' + r.count + ' × ' + name + '. Collect all to switch items.'
        } else {
          if (!craft(pack, r)) return
          const index = pack.findIndex((item) => item?.id === r.output)
          if (index >= 0 && index < 9) w.slot = index
          $('craftNote').textContent = 'Crafted ' + r.count + ' × ' + name
        }
        selected = null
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
    const canDrop = !!onDrop && !!source && selected[0] === pack
    $('dropActions').hidden = !canDrop
    $('craftNote').hidden = canDrop
    if (canDrop) $('dropStack').disabled = source.count === 1
    $('pickNote').textContent = source
      ? blocks[source.id].name +
        ' × ' +
        source.count +
        (nutrition(source.id)
          ? ' · +' + nutrition(source.id) + ' hunger each'
          : ' · Select a destination')
      : 'Select a stack, then a destination.'
    if (chest) grid($('chestGrid'), chest, 0, 27)
    else if (updateRecipes) showRecipes()
    if (smelting) updateFurnace()
  }
  // Only the meter changes continuously. Keep the recipe list, inventory
  // canvases, scroll position and current selection intact while waiting.
  let last
  function updateFurnace() {
    const state = furnaceState(w, furnaceKey)
    if (state === null && last === null) return
    const { id = 62, ready = 0, pending = 0, remaining = 0, progress = 0 } = state ?? {}
    if (last === undefined || last?.id !== state?.id) {
      $('collect').firstElementChild.replaceChildren(icon(id))
      $('smeltName').textContent = state ? blocks[id].name : 'Furnace idle'
    }
    if (last === undefined || last?.ready !== state?.ready || last?.pending !== state?.pending) {
      $('collect').disabled = !ready
      $('smelter').dataset.phase = pending ? 'burning' : ready ? 'ready' : 'idle'
      $('smeltCount').textContent = state
        ? pending + ' left · ' + ready + ' ready'
        : SECONDS + 's per item'
      if (state && last === undefined) $('craftNote').textContent = 'Collect all to switch items.'
      if (ready && !pending && last?.pending)
        $('craftNote').textContent =
          id === 88
            ? 'Baking complete. Collect your potatoes.'
            : 'Smelting complete. Collect your items.'
    }
    if (Math.ceil(remaining) !== Math.ceil(last?.remaining))
      $('smeltTime').textContent = pending ? Math.ceil(remaining) + 's' : ''
    if (progress !== last?.progress) $('smelter').style.setProperty('--progress', progress)
    last = state
  }
  if (smelting) {
    $('collect').onclick = () => {
      const state = furnaceState(w, furnaceKey)
      if (!state?.ready) return
      const count = collect(w, furnaceKey)
      if (!count) {
        $('craftNote').textContent = 'Backpack full. Make room to collect.'
        return
      }
      onFurnaceChange?.()
      selected = null
      const index = pack.findIndex((item) => item?.id === state.id)
      if (index >= 0 && index < 9) w.slot = index
      $('craftNote').textContent =
        'Collected ' +
        count +
        ' × ' +
        blocks[state.id].name +
        (count < state.ready ? '. Backpack full.' : '')
      chosen.clear()
      refresh()
    }
  }
  if (!chest) {
    recipeTaps($('recipes'))
    $('recipeSearch').oninput = showRecipes
  }
  refresh()
  if (smelting) return updateFurnace
}
