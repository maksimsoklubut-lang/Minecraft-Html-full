import { listWorlds, loadWorld, saveWorld, deleteWorld, validateWorld } from './saves.js'
import { blocks, icon } from './blocks.js'
import { prepareSurvival } from './survival.js'
import { durability } from './items.js'
import { glyph, weatherIcon } from './icons.js'
import { weatherModes } from './weather.js'
import { play, setVolume } from './audio.js'

export const $ = (id) => document.getElementById(id)
const panel = $('panel')
let back, timer
export function notify(message) {
  clearTimeout(timer)
  $('notice').textContent = message
  $('notice').hidden = false
  timer = setTimeout(() => ($('notice').hidden = true), 3000)
}
export function close() {
  $('overlay').hidden = true
  $('home').inert = false
  back = null
  panel.replaceChildren()
}
export function modal(title, html, goBack, wide = false) {
  $('home').inert = true
  $('overlay').hidden = false
  panel.className = wide ? 'wide' : ''
  panel.innerHTML = '<h2 id="heading"></h2>' + html
  $('heading').textContent = title
  panel.scrollTop = 0
  back = goBack
  if ($('back')) $('back').onclick = goBack
}
export function escapeMenu() {
  back?.()
}
const returnButton = '<button class="btn" id="back">Back</button>'
const uid = () =>
  Array.from(crypto.getRandomValues(new Uint32Array(4)), (x) => x.toString(16).padStart(8, '0')).join('')
export function modeName(w) {
  return w.mode === 'survival' ? 'Survival' : 'Creative'
}
function makeWorld(
  name = 'Mossvale',
  seed = 12345,
  flat = false,
  mode = 'creative',
  time = 0.09,
  farm = false,
  keepInventory = true,
  weather = 'auto'
) {
  const w = {
    mode,
    id: uid(),
    name,
    seed,
    flat,
    updated: Date.now(),
    player: null,
    time,
    weather: { mode: weather, time: 0 },
    hotbar: [1, 3, 4, 9, 8, 10, 5, 11, 23],
    slot: 0,
    edits: {}
  }
  if (mode !== 'survival') return w
  w.keepInventory = keepInventory
  return prepareSurvival(w, farm)
}
function seedNumber(value) {
  if (!value) return crypto.getRandomValues(new Int32Array(1))[0]
  if (/^[-+]?\d+$/.test(value)) return Number(BigInt(value) & 0xffffffffn) | 0
  let hash = 0
  for (const letter of value) hash = (Math.imul(31, hash) + letter.codePointAt(0)) | 0
  return hash
}
export const settings = {
  distance: matchMedia('(pointer:coarse)').matches ? 4 : 6,
  scale: 100,
  auto: true,
  compatibility: false,
  fov: 72,
  sensitivity: 100,
  volume: 65,
  clouds: true,
  particles: true,
  animals: true,
  hostiles: true,
  dayCycle: true
}
try {
  Object.assign(settings, JSON.parse(localStorage.getItem('mossvale.settings')))
} catch {}
function apply() {
  setVolume(settings.volume / 100)
  $('sound').innerHTML = glyph(settings.volume ? 'sound' : 'mute')
  $('sound').setAttribute('aria-pressed', String(!!settings.volume))
  try {
    localStorage.setItem('mossvale.settings', JSON.stringify(settings))
  } catch {}
}
const labels = { auto: 'Auto', clear: 'Clear', rain: 'Rain', snow: 'Snow' }
const weatherPicker =
  '<div id="weather" role="group" aria-label="Weather"><span>Weather</span>' +
  weatherModes
    .map(
      (mode) =>
        '<button type="button" data-weather="' +
        mode +
        '">' +
        weatherIcon(mode) +
        labels[mode] +
        '</button>'
    )
    .join('') +
  '</div>'

function chooseWeather(state) {
  const buttons = $('weather').querySelectorAll('button')
  function choose(mode) {
    state.mode = mode
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.weather === mode))
  }
  for (const b of buttons) b.onclick = () => choose(b.dataset.weather)
  choose(state.mode)
}

export function weatherReport({ kind, next, seconds }) {
  const when = seconds >= 60 ? Math.floor(seconds / 60) + 'm ' + (seconds % 60) + 's' : seconds + 's'
  const change = next ? labels[next] + ' in ' + when : 'Fixed weather'
  return '<div id="forecast">' + weatherIcon(kind) + labels[kind] + '<small>' + change + '</small></div>'
}

export function setCompatibility(value) {
  settings.compatibility = value
  apply()
}

export function options(done, world = null, softwareOnly = false) {
  const sliders = [
    ['distance', 'Chunk radius', 2, 9, 1, ''],
    ['scale', 'Resolution', 50, 100, 5, '%'],
    ['fov', 'Field of view', 50, 100, 1, '°'],
    ['sensitivity', 'Sensitivity', 25, 200, 5, '%'],
    ['volume', 'Sound', 0, 100, 5, '%']
  ]
  const toggles = [
    ['compatibility', 'Compatibility mode'],
    ['auto', 'Adaptive resolution'],
    ['clouds', 'Clouds'],
    ['particles', 'Weather particles'],
    ['animals', 'Wildlife'],
    ['hostiles', 'Night creatures'],
    ['dayCycle', 'Daylight cycle']
  ]
  modal(
    'Settings',
    sliders
      .map(
        ([id, label, min, max, step, suffix]) =>
          `<label><span>${label} <small id="value-${id}">${settings[id]}${suffix}</small></span><input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${settings[id]}"></label>`
      )
      .join('') +
      toggles
        .map(
          ([id, label]) =>
            `<label>${label}<input type="checkbox" id="${id}" ${settings[id] ? 'checked' : ''}></label>`
        )
        .join('') +
      (world?.mode === 'survival'
        ? '<label>Keep items on death<input type="checkbox" id="keepInventory"></label>'
        : '') +
      (world ? weatherPicker : '') +
      '<button class="btn green" id="back">Done</button>',
    done
  )
  if (world) chooseWeather(world.weather)
  if (softwareOnly) {
    $('compatibility').checked = true
    $('compatibility').disabled = true
  }
  if ($('keepInventory')) {
    $('keepInventory').checked = world.keepInventory
    $('keepInventory').onchange = () => {
      world.keepInventory = $('keepInventory').checked
    }
  }
  for (const [id, , , , , suffix] of sliders) {
    $(id).oninput = () => {
      settings[id] = +$(id).value
      $('value-' + id).textContent = settings[id] + suffix
      apply()
    }
  }
  for (const [id] of toggles)
    $(id).onchange = () => {
      settings[id] = $(id).checked
      apply()
    }
}
export function controls(done) {
  const pairs = [
    ['W A S D', 'Move'],
    ['Mouse / drag', 'Look around'],
    ['Left / right click', 'Mine or attack / use'],
    ['Middle click', 'Pick block'],
    ['1–9 / wheel', 'Select slot'],
    ['E', 'Inventory'],
    ['Q / Shift + Q', 'Drop one / stack'],
    ['Space', 'Jump / ascend'],
    ['Shift', 'Sneak / descend'],
    ['Ctrl', 'Sprint'],
    ['F / double Space', 'Fly in Creative'],
    ['F3', 'Performance'],
    ['Esc', 'Pause / back']
  ]
  modal(
    'How to Play',
    '<p>Aim at a block within six blocks. In Survival, hold Break to collect logs, then open Inventory to craft planks and a table. Place the table, aim at it and press Use to make tools.</p><p>At night, aim at a Duskling and hold Attack or left click. Three hits give you Glowstone. Place Glowstone or a Lamp to keep Dusklings six blocks away.</p><p>Craft a wooden hoe at a table. Aim it at grass and watch for carrots or potatoes. Till grass or dirt, then plant a vegetable or wheat seeds. Break tall grass for seeds. Crops grow in 60 seconds, or 30 with water within four blocks. Rain also waters exposed crops and halves their remaining time. Use a ripe crop to harvest it.</p><p>Pause to check the forecast. Change Weather in Settings. Auto brings rain below Y 86 and snow higher up. Leaves, glass and other roofs keep rain out.</p><p>Choose a furnace recipe to bake potatoes or smelt ore. Press Collect to take finished items. Combine a baked potato, a carrot and a bowl in Inventory to make stew. You get the bowl back after eating.</p><p>In Inventory, select a stack to drop one item or the whole stack. Walk over items to pick them up. Turn off Keep items on death to leave your backpack where you fall. Follow the gold arrow to recover it.</p><div class="keylist">' +
      pairs
        .flat()
        .map((text) => '<span>' + text + '</span>')
        .join('') +
      '</div><p>On touchscreens, drag to look and use the stick to move. Select food and aim away from crops and stations to eat. Hold Down to place against a workstation. In Creative, use Fly, Jump and Down.</p>' +
      returnButton,
    done
  )
}
export function download(record) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify({ ...record, updated: Date.now() })], { type: 'application/json' })
  )
  a.download = record.name + '.mossvale.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
export function bindMenu(start) {
  document
    .querySelectorAll('[data-icon]')
    .forEach((button) => button.insertAdjacentHTML('afterbegin', glyph(button.dataset.icon)))
  document.addEventListener(
    'click',
    (e) => {
      if (e.target.closest('button')) play('click')
    },
    true
  )
  apply()
  $('sound').onclick = () => {
    settings.volume = settings.volume ? 0 : 65
    apply()
  }
  $('full').hidden = !document.fullscreenEnabled
  $('full').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      notify('Fullscreen unavailable')
    }
  }
  $('help').onclick = () => controls(close)
  $('settings').onclick = () => options(close)
  $('play').onclick = async () => {
    try {
      const latest = (await listWorlds())[0]
      start(latest ? await loadWorld(latest.id) : makeWorld())
    } catch {
      notify('Storage unavailable. This world is temporary.')
      start(makeWorld())
    }
  }
  function create(backTo = worlds) {
    const weather = { mode: 'auto' }
    modal(
      'New World',
      `<div class="row modes"><button class="btn green" id="survival">Survival</button><button class="btn" id="creative">Creative</button></div>
      <div class="world-rules"><p id="description"></p>
        <label id="deathRule">Keep items on death<input type="checkbox" id="keepInventory" checked></label>
      </div>
      <input id="name" maxlength="60" aria-label="World name" value="New World">
      <input id="seed" placeholder="Seed (leave blank for random)" aria-label="Seed" maxlength="64">
      <label class="terrain">Terrain<select id="type"><option>Natural</option><option>Superflat</option><option id="farm" value="farm">Lakeside Farm</option></select></label>
      <label class="start-time">Start time<select id="startTime"><option>Morning</option><option>Night</option></select></label>
      ${weatherPicker}
      <button class="btn green" id="create">Create &amp; Play</button>${returnButton}`,
      backTo
    )
    chooseWeather(weather)
    let mode,
      customSeed = ''
    const hasFarm = () => $('type').value === 'farm'
    function choose(id) {
      mode = id
      for (const m of ['creative', 'survival']) {
        $(m).classList.toggle('green', m === mode)
        $(m).setAttribute('aria-pressed', String(m === mode))
      }
      if (mode === 'creative' && hasFarm()) $('type').selectedIndex = 0
      $('farm').hidden = $('farm').disabled = mode === 'creative'
      const farm = hasFarm()
      if (farm !== $('seed').disabled) {
        if (farm) customSeed = $('seed').value
        $('seed').disabled = farm
        $('seed').value = farm ? '12345' : customSeed
        if ($('name').value === (farm ? 'New World' : 'Lakeside Farm'))
          $('name').value = farm ? 'Lakeside Farm' : 'New World'
      }
      $('deathRule').hidden = mode !== 'survival'
      $('description').textContent = farm
        ? 'Grow vegetables and bake potatoes by the lake.'
        : mode === 'survival' && $('startTime').selectedIndex === 1 && settings.hostiles
          ? 'Face Dusklings at night. Place Glowstone for protection.'
          : mode === 'survival'
            ? 'Gather wood, craft tools and find food.'
            : 'Build freely with unlimited blocks and flight.'
    }
    $('type').onchange = $('startTime').onchange = () => choose(mode)
    $('survival').onclick = () => choose('survival')
    $('creative').onclick = () => choose('creative')
    $('survival').prepend(icon(65))
    $('creative').prepend(icon(1))
    choose('survival')
    $('create').onclick = () =>
      start(
        makeWorld(
          $('name').value.trim() || 'New World',
          hasFarm() ? 12345 : seedNumber($('seed').value.trim()),
          $('type').selectedIndex === 1,
          mode,
          $('startTime').selectedIndex === 1 ? 0.66 : hasFarm() ? 0.065 : 0.09,
          hasFarm(),
          $('keepInventory').checked,
          weather.mode
        )
      )
  }
  $('fresh').onclick = () => create(close)
  function manage(w) {
    modal(
      w.name,
      `<p>Seed ${w.seed} · ${w.flat ? 'Superflat' : 'Natural'} · ${modeName(w)}</p>
      <button class="btn green" id="open">Play World</button>
      <button class="btn" id="rename">Rename</button>
      <button class="btn" id="export">Export</button>
      <button class="btn danger" id="delete">Delete</button>${returnButton}`,
      worlds
    )
    $('open').onclick = () => start(w)
    $('export').onclick = () => download(w)
    $('rename').onclick = () => {
      modal(
        'Rename World',
        '<input id="name" aria-label="World name" maxlength="128"><button class="btn green" id="renameSave">Save</button>' +
          returnButton,
        () => manage(w)
      )
      $('name').value = w.name
      $('renameSave').onclick = async () => {
        const name = $('name').value.trim()
        if (!name) return notify('Enter a world name')
        try {
          await saveWorld({ ...w, name })
          worlds()
        } catch {
          notify('Could not rename this world')
        }
      }
    }
    $('delete').onclick = () => {
      modal(
        'Delete this world?',
        '<p id="warning"></p><button class="btn danger" id="erase">Delete Forever</button>' +
          returnButton,
        () => manage(w)
      )
      $('warning').textContent = w.name + ' will be permanently deleted from this browser.'
      $('erase').onclick = async () => {
        try {
          await deleteWorld(w.id)
          worlds()
        } catch {
          notify('Could not delete this world')
        }
      }
    }
  }
  async function worlds() {
    modal(
      'My Worlds',
      `<div class="row"><button id="new" class="btn green">New World</button><button id="import" class="btn">Import</button></div>
      <input id="file" type="file" accept=".json" hidden><div id="worldList"></div>
      <p>Worlds are saved in this browser.</p>${returnButton}`,
      close
    )
    $('new').onclick = () => create()
    $('import').onclick = () => $('file').click()
    $('file').onchange = async (e) => {
      try {
        const file = e.target.files[0]
        if (!file) return
        if (file.size > 32 * 1024 * 1024) return notify('Save exceeds 32 MB')
        const record = validateWorld(JSON.parse(await file.text()))
        record.id = uid()
        try {
          await saveWorld(record)
          worlds()
        } catch {
          modal(
            'Temporary World',
            '<p>This browser cannot store the imported world. Export a new copy before leaving.</p><button id="temporary" class="btn green">Play Once</button>' +
              returnButton,
            worlds
          )
          $('temporary').onclick = () => start(record)
        }
      } catch {
        notify('Could not import this save file')
      }
    }
    const list = $('worldList')
    try {
      const rows = await listWorlds()
      if (!rows.length)
        list.innerHTML =
          '<p>No worlds yet. Choose Play on the title screen to explore Mossvale, or create your own world.</p>'
      for (const row of rows) {
        const button = document.createElement('button')
        button.className = 'entry'
        const text = document.createElement('span')
        text.textContent = row.name
        const info = document.createElement('small')
        info.textContent =
          modeName(row) +
          ' · ' +
          (row.flat ? 'Superflat' : 'Natural') +
          ' · ' +
          new Date(row.updated).toLocaleDateString('en')
        text.append(info)
        button.append(icon(row.flat ? 9 : 1), text, '›')
        button.onclick = async () => {
          try {
            manage(await loadWorld(row.id))
          } catch {
            notify('Could not open this save')
          }
        }
        list.append(button)
      }
    } catch {
      notify('Storage unavailable')
    }
  }
  $('worlds').onclick = worlds
}
function stackButton(stack) {
  const b = document.createElement('button')
  b.type = 'button'
  if (!stack) {
    b.title = 'Empty slot'
    b.setAttribute('aria-label', b.title)
    return b
  }
  const { id, count, wear } = stack
  b.title = blocks[id].name
  b.append(icon(id))
  if (count > 1) {
    const qty = document.createElement('span')
    qty.className = 'quantity'
    qty.textContent = count
    b.append(qty)
  }
  const max = durability(id)
  if (max) {
    const bar = document.createElement('i')
    bar.className = 'condition'
    bar.style.setProperty('--remaining', Math.max(0, 100 - (100 * wear) / max) + '%')
    b.append(bar)
    b.title += ' · ' + Math.max(0, max - wear) + ' / ' + max
  }
  b.setAttribute('aria-label', b.title + (count > 1 ? ' × ' + count : ''))
  return b
}
// Preserve each 64×64 canvas across selection changes. Include count and
// wear in the key because splitting and mining can mutate a stack in place.
export function stackAt(container, index, stack) {
  const key = stack ? [stack.id, stack.count, stack.wear].join('/') : ''
  const previous = container.children[index]
  if (previous?.dataset.stack === key) return previous
  const b = stackButton(stack)
  b.dataset.stack = key
  if (previous) previous.replaceWith(b)
  else container.append(b)
  return b
}
export function slots(container, w, select) {
  w.hotbar.forEach((id, index) => {
    const b = stackAt(container, index, w.mode === 'survival' ? w.pack[index] : { id, count: 1 })
    b.classList.toggle('selected', w.slot === index)
    b.onclick = () => select(index)
  })
}
export function inventory(w, done) {
  modal(
    'Inventory',
    `<input type="search" placeholder="Search blocks" id="search" aria-label="Search blocks">
    <div class="palette" id="palette"></div><p id="selection"></p>
    <div id="belt" class="slots"></div><button class="btn green" id="back">Done</button>`,
    done,
    true
  )
  function belt() {
    slots($('belt'), w, (i) => {
      w.slot = i
      belt()
    })
    $('selection').textContent =
      'Slot ' + (w.slot + 1) + ' · ' + blocks[w.hotbar[w.slot]].name + ' — choose a block'
  }
  function filter() {
    const grid = $('palette')
    grid.replaceChildren()
    const term = $('search').value.toLowerCase().trim()
    blocks.forEach(({ name }, id) => {
      if (!id || blocks[id].item || blocks[id].internal || !name.toLowerCase().includes(term)) return
      const b = document.createElement('button')
      b.append(icon(id))
      b.title = name
      b.onclick = () => {
        w.hotbar[w.slot] = id
        belt()
      }
      grid.append(b)
    })
    if (!grid.childElementCount) grid.innerHTML = '<p style="grid-column:1/-1">No blocks found</p>'
  }
  $('search').oninput = filter
  belt()
  filter()
}
