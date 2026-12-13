import { LiteView } from './src/lite-view.js'
import { View } from './src/view.js'
import { Player } from './src/player.js'
import { safeSpawn } from './src/spawn.js'
import { Vitals, newVitals, nutrition } from './src/vitals.js'
import { meters } from './src/meters.js'
import { GroundItems, bearing } from './src/loot.js'
import { Production } from './src/production.js'
import { mine } from './src/items.js'
import { chestKey, stationFor, spend, takeBlock, eatSelected, useAction } from './src/survival.js'
import { cropForSeed, ripeCrop } from './src/crops.js'
import { workshop } from './src/workshop.js'
import { Night, nightTime } from './src/night.js'
import { DuskView } from './src/dusk-view.js'
import { Wildlife } from './src/wildlife.js'
import { blocks, icon, atlasReady, isCrop, isPlant } from './src/blocks.js'
import { setupInput } from './src/input.js'
import { play, chime, setRain } from './src/audio.js'
import { Weather, forecast } from './src/weather.js'
import { saveWorld } from './src/saves.js'
import {
  $,
  bindMenu,
  download,
  modal,
  close,
  escapeMenu,
  settings,
  options,
  setCompatibility,
  weatherReport,
  controls,
  inventory,
  modeName,
  slots,
  notify
} from './src/menu.js'

const canvas = $('game')
let view, world, record, player, animals, night, duskView, weather
let webView,
  liteView,
  graphicsFailed = false

function selectView() {
  if (!settings.compatibility && !graphicsFailed) {
    try {
      if (!canvas.getContext('webgl2', { powerPreference: 'high-performance', alpha: false })) {
        throw Error('WebGL 2 is unavailable')
      }
      webView ??= new View(canvas)
      return webView
    } catch (error) {
      graphicsFailed = true
      console.warn('Using software graphics.', error)
    }
  }
  liteView ??= new LiteView(canvas)
  return liteView
}
let mode = 'title',
  handTimer,
  hintTimer,
  frameId
let last,
  elapsed = 0,
  light = 1,
  scale,
  frames = 0,
  sampleTime = 0,
  goodSamples = 0
let saving = false,
  saveFailed = false

function look(dx, dy) {
  player.look((dx * settings.sensitivity) / 100, (dy * settings.sensitivity) / 100)
}
const active = () => mode === 'game'
const input = setupInput(canvas, {
  active,
  look,
  pause,
  action,
  cancelBreak,
  slot,
  inventory: bag,
  drop(all) {
    if (!ground) return
    cancelBreak()
    const stack = record.pack[record.slot]
    const count = all ? stack?.count : 1
    const err = ground.toss(player, record.slot, all)
    if (err) return itemLabel(err)
    slot(record.slot, true)
    swing()
    itemLabel('Dropped ' + count + ' × ' + blocks[stack.id].name)
  },
  cycle: (direction) => slot((record.slot + direction + 9) % 9),
  flight: () => {
    if (vitals) return
    player.toggleFlight()
    notify(player.flying ? 'Flight enabled' : 'Flight disabled')
  },
  debug: () => {
    $('stats').hidden = !$('stats').hidden
  }
})
const selected = () => record.hotbar[record.slot]
let ground,
  production,
  furnaceTimer,
  harvested = false
let vitals = null,
  mining = null
function cancelBreak() {
  mining = null
  $('mining').hidden = true
}
function itemLabel(text) {
  clearTimeout(handTimer)
  $('item').textContent = text
  handTimer = setTimeout(() => ($('item').textContent = ''), 1450)
}
function slot(index, silent = false) {
  cancelBreak()
  record.slot = index
  refreshHeld(silent)
}
function refreshHeld(silent) {
  slots($('hotbar'), record, slot)
  const id = selected()
  const held = $('held')
  if (held.dataset.id !== String(id)) {
    held.dataset.id = id
    held.replaceChildren(...(id ? [icon(id)] : []))
  }
  const points = nutrition(id)
  itemLabel(
    silent ? '' : id ? blocks[id].name + (points ? ' · +' + points + ' hunger' : '') : 'Empty hand'
  )
}
function target() {
  return player.pick(world.get, selected() === 6)
}
function swing() {
  $('held').animate?.(
    [
      { transform: 'rotate(-9deg)' },
      { transform: 'translate(-35%,-20%) rotate(-36deg)' },
      { transform: 'rotate(-9deg)' }
    ],
    { duration: 180 }
  )
}
function startBreak(hit) {
  if (!hit) return
  const key = chestKey(hit)
  if (mining?.key === key) return
  if (record.furnaces[key]) return itemLabel('Collect the furnace output first')
  if (hit.id === 80 && isCrop(world.get(hit.x, hit.y + 1, hit.z)))
    return itemLabel('Harvest the crop first')
  const { seconds, drop, requiredTool } = mine(hit.id, selected())
  if (!Number.isFinite(seconds)) return itemLabel('Unbreakable')
  mining = { hit, key, seconds, progress: 0, strike: 0 }
  $('mining').hidden = false
  $('mining').firstChild.textContent =
    blocks[hit.id].name + (drop ? '' : ' · Needs ' + blocks[requiredTool].name)
  $('mining').lastChild.style.width = '0%'
}
function finishBreak(hit) {
  const { x, y, z, id } = hit
  if (vitals) {
    cancelBreak()
    const { error, loot, broken, dropped } = takeBlock(record, world, hit, Math.random, ground)
    if (error) return itemLabel(error)
    vitals.activity()
    slot(record.slot, true)
    if (isCrop(id)) {
      harvested = true
      production.schedule(chestKey(hit))
    }
    if (dropped) itemLabel('Backpack full · Items on ground')
    else if (id === 84) itemLabel('+1 Wheat · +2 Wheat Seeds')
    else if (ripeCrop(id)) itemLabel('+3 ' + blocks[id].name)
    else if (broken) itemLabel('Tool broke')
    else if (loot) itemLabel('+1 ' + blocks[loot].name)
  } else if (y === 0 || !world.set(x, y, z, 0)) return
  if (isPlant(world.get(x, y + 1, z))) world.set(x, y + 1, z, 0)
  play('break', id)
  view.scatter?.(hit, elapsed)
  swing()
}
function dig(dt, hit) {
  if (!mining) return
  if (!hit || mining.key !== chestKey(hit) || mining.hit.id !== hit.id) return cancelBreak()
  mining.progress += dt
  if (mining.progress >= mining.seconds) return finishBreak(hit)
  if (mining.progress >= mining.strike) {
    swing()
    play('step', hit.id)
    mining.strike += 0.35
  }
  $('mining').lastChild.style.width = Math.floor((100 * mining.progress) / mining.seconds) + '%'
}
let fought = false
function strike(mob) {
  fought = true
  cancelBreak()
  const result = night.strike(mob)
  if (!result) return
  swing()
  if (result === 'hit') play('break', 5)
  else chime(true)
  if (result !== 'hit') {
    slot(record.slot, true)
    if (result === 'full') {
      const dropped = ground.leave({ id: 43, count: 1, wear: 0 }, mob.x, mob.y, mob.z)
      itemLabel(dropped ? 'Glowstone on ground' : 'Backpack full')
    } else itemLabel('+1 Glowstone · Place for protection')
  }
}
function action(kind, repeated = false) {
  // A held control must not dig up or build on the newly exposed soil.
  if (!repeated) harvested = false
  if (harvested) return
  if (kind === 'break' && night?.active) {
    if (!repeated) fought = false
    const mob = night.target(player)
    if (mob) return strike(mob)
    // Keep holding after winning without digging the ground behind the target.
    if (fought) return
  }
  const hit = target()
  if (kind === 'break') {
    if (vitals) startBreak(hit)
    else if (hit) finishBreak(hit)
    return
  }
  cancelBreak()
  const id = selected()
  if (kind === 'pick') {
    if (!hit) return
    const existing = record.hotbar.indexOf(hit.id)
    if (existing < 0) {
      if (vitals) return itemLabel('Block not on hotbar')
      record.hotbar[record.slot] = hit.id
    }
    slot(existing < 0 ? record.slot : existing)
    return
  }
  if (vitals) {
    const down = input.read().down
    const use = useAction(id, hit?.id, down)
    if (hit && stationFor(hit.id) && !down) {
      if (!repeated) bag(stationFor(hit.id), chestKey(hit))
      return
    }
    if (use === 'Harvest') {
      if (!repeated) finishBreak(hit)
      return
    }
    if (use === 'Eat') {
      if (repeated) return
      const { error } = eatSelected(record, vitals)
      if (error) return itemLabel(error)
      play('eat')
      slot(record.slot, true)
      itemLabel('Ate ' + blocks[id].name)
      swing()
      return
    }
    if (id === 79 || cropForSeed(id)) {
      if (repeated || isCrop(hit?.id)) return
      const result = production.use(hit)
      if (result.error) return itemLabel(result.error)
      vitals.activity()
      play(result.id === 80 ? 'till' : 'place', result.id)
      slot(record.slot, true)
      if (result.found)
        itemLabel('Found a ' + blocks[result.found].name + (result.broken ? ' · Hoe broke' : ''))
      else if (result.broken) itemLabel('Hoe broke')
      else if (result.id === 80) itemLabel('Soil tilled · Plant a crop')
      swing()
      return
    }
    if (!id || blocks[id].item) return
  }
  if (!hit) return
  let { x, y, z, nx, ny, nz } = hit
  if (isCrop(hit.id)) return
  if (!isPlant(hit.id)) {
    x += nx
    y += ny
    z += nz
  }
  const there = world.get(x, y, z)
  if (isCrop(there) || (there !== 0 && there !== 6 && !isPlant(there))) return
  if (isPlant(id)) {
    const ground = world.get(x, y - 1, z)
    if (!ground || isPlant(ground) || ground === 6) return
  } else if (id !== 6 && player.overlaps(x, y, z)) return
  if (!world.set(x, y, z, id)) return
  if (vitals) {
    spend(record)
    slot(record.slot, true)
  }
  play('place', id)
  swing()
}
function resize() {
  if (view) view.resize(scale, settings.fov)
}
window.addEventListener('resize', resize)
function sample(dt) {
  sampleTime += dt
  frames++
  if (sampleTime < 1) return
  const fps = frames / sampleTime
  if (!$('stats').hidden) {
    const renderer = view.lite
      ? 'Canvas 2D'
      : view.renderer.info.render.calls + ' draws' + (world.local ? ' · Local' : '')
    const xyz = [player.x, player.y, player.z].map((x) => x.toFixed(1)).join('  ')
    $('stats').textContent = [
      Math.round(fps) + ' FPS   ' + (1000 / fps).toFixed(1) + ' ms   ' + Math.round(scale * 100) + '%',
      renderer + '   ' + world.chunks.size + ' chunks',
      'XYZ ' + xyz,
      'Seed ' + record.seed,
      'Weather ' + forecast(record, player.y).kind + ' · ' + weather.count + ' particles'
    ].join('\n')
  }
  // Hysteresis prevents resize thrashing. Skip samples while streaming
  // near chunks so the initial upload doesn't set the graphics budget.
  if (settings.auto && world.progress(2) === 1) {
    goodSamples = fps > 54 ? goodSamples + 1 : 0
    const before = scale
    if (fps < 29) scale = Math.max(0.5, scale - 0.1)
    if (goodSamples >= 5) {
      scale = Math.min(settings.scale / 100, scale + 0.05)
      goodSamples = 0
    }
    if (Math.abs(before - scale) > 0.001) resize()
  }
  sampleTime = frames = 0
}
function encounterHud(mob) {
  const label = $('night')
  const showStatus = !!night?.active && !mob
  if (label.hidden === showStatus) label.hidden = !showStatus
  if (showStatus) {
    let nearby = null,
      range = 7
    if (!night.safe)
      for (const m of night.mobs) {
        const distance = Math.hypot(m.x - player.x, m.y - player.y, m.z - player.z)
        if (distance < range) {
          nearby = m
          range = distance
        }
      }
    if (nearby && !nearby.heard) {
      nearby.heard = true
      chime()
    }
    let text = night.safe ? 'Protected' : 'Night'
    if (nearby) {
      const dx = nearby.x - player.x,
        dz = nearby.z - player.z
      const angle = Math.atan2(-dx, -dz) - player.yaw
      text =
        Math.cos(angle) < -0.65
          ? 'Behind you'
          : Math.abs(Math.sin(angle)) < 0.45
            ? 'Duskling'
            : Math.sin(angle) > 0
              ? 'On your left'
              : 'On your right'
    }
    if (label.lastElementChild.textContent !== text) {
      label.lastElementChild.textContent = text
      label.className = night.safe ? 'safe' : nearby ? 'alert' : ''
    }
  }
  const enemy = $('enemy')
  if (enemy.hidden === !!mob) {
    enemy.hidden = !mob
    input.setAttack(!!mob)
  }
  if (mob && enemy.dataset.hp !== String(mob.hp)) enemy.dataset.hp = mob.hp
}
function updateLoot(dt) {
  const change = ground.update(dt, player)
  if (change?.received) {
    refreshHeld(true)
    if (change.recovered) {
      chime(true)
      itemLabel(change.full ? 'Recovered some items · Backpack full' : 'Backpack recovered')
    } else {
      play('pickup')
      const name = change.kind > 0 ? blocks[change.kind].name : 'items'
      itemLabel('+' + change.received + ' ' + name + (change.full ? ' · Backpack full' : ''))
    }
  } else if (change?.full) itemLabel('Backpack full · Free a slot to collect')
  const target = ground.nearest
  const badge = $('waypoint')
  if (badge.hidden === !!target) badge.hidden = !target
  if (!target) return
  const { angle, height, distance } = bearing(player, target)
  const arrow = badge.firstElementChild
  const rotation = 'rotate(' + angle + 'deg)'
  if (arrow.style.transform !== rotation) arrow.style.transform = rotation
  const label = badge.lastElementChild
  const text =
    'Pack · ' +
    distance +
    ' m' +
    (Math.abs(height) > 1 ? ' · ' + Math.abs(height) + (height > 0 ? ' up' : ' down') : '')
  if (label.textContent !== text) label.textContent = text
}

function lootPrompt() {
  const d = ground.focus
  if (!d) return ''
  const name = d.items ? 'Lost pack' : blocks[d.id].name + (d.count > 1 ? ' × ' + d.count : '')
  return name + (ground.full ? ' · Backpack full' : ' · Walk closer')
}

function frame(now) {
  if (!active()) return
  const dt = Math.max(0, (now - last) / 1000)
  last = now
  sample(dt)
  const step = Math.min(0.1, dt)
  elapsed += step
  if (settings.dayCycle) record.time = (record.time + step / 1200) % 1
  const controls = input.read()
  if (vitals && record.vitals.hunger <= 6) controls.sprint = false
  weather.advance(Math.min(1, dt))
  production?.advance(Math.min(1, dt))
  player.tick(step, controls, world.get, play)
  let hit = target()
  if (vitals) {
    const before = record.vitals.health
    const wasNight = night.active
    night.update(step, player, vitals, settings.hostiles)
    if (!wasNight && night.active && !night.safe && !saveFailed) {
      const key = matchMedia('(pointer:coarse)').matches ? 'Attack' : 'left click'
      notify('Nightfall · Aim at a Duskling and hold ' + key + '.')
    }
    if (wasNight && !night.active && settings.hostiles) notify('Daybreak · The Dusklings have vanished.')
    const mob = night.target(player)
    if (mob) hit = null
    encounterHud(mob)
    const cause = vitals.update(step, player, controls)
    meters(record.vitals)
    if (before > record.vitals.health) play('hurt')
    if (cause) return death(cause)
    updateLoot(step)
    dig(step, hit)
    input.setUse(useAction(selected(), hit?.id, controls.down))
    const prompt = mob
      ? ''
      : (hit && !controls.down
          ? production.prompt(hit, selected()) ||
            (stationFor(hit.id) ? 'Use · ' + blocks[hit.id].name : '')
          : '') || lootPrompt()
    if ($('prompt').textContent !== prompt) $('prompt').textContent = prompt
  }
  world.move(player.x, player.z, settings.distance, player.eyeY)
  weather.update(player, settings.particles)
  setRain(weather.volume)
  animals?.update(step, player, world.get, light)
  if (night?.mobs.length && !view.lite) duskView ??= new DuskView(view.scene)
  duskView?.update(night.mobs, elapsed)
  light = view.draw(
    player,
    hit,
    record.time,
    elapsed,
    settings.distance,
    settings.clouds,
    night?.mobs,
    ground?.visible,
    weather
  )
  frameId = requestAnimationFrame(frame)
}
function resume() {
  clearInterval(furnaceTimer)
  weather.advance(0)
  close()
  mode = 'game'
  $('hud').hidden = false
  $('hud').classList.toggle('survival', !!vitals)
  input.setUse(vitals ? 'Use' : 'Place')
  meters(vitals ? record.vitals : null)
  $('home').hidden = true
  if (liteView) liteView.canvas.hidden = view !== liteView
  canvas.hidden = false
  if (!view.lite && settings.animals && !animals)
    animals = new Wildlife(view.scene, record.seed, record.flat)
  if (!settings.animals && animals) {
    animals.dispose()
    animals = null
  }
  slot(record.slot, true)
  scale = Math.min(scale, settings.scale / 100)
  resize()
  last = performance.now()
  frames = sampleTime = goodSamples = 0
  input.lock()
  cancelAnimationFrame(frameId)
  frameId = requestAnimationFrame(frame)
}
function stop(next) {
  setRain(0)
  clearInterval(furnaceTimer)
  mode = next
  cancelAnimationFrame(frameId)
  cancelBreak()
  $('prompt').textContent = ''
  $('waypoint').hidden = true
  $('notice').hidden = true
  input.reset()
  $('hud').hidden = true
  clearTimeout(hintTimer)
  $('hint').textContent = ''
}
function bag(station = 'hand', key = null) {
  if (!active() && mode !== 'pause') return
  stop('bag')
  if (!vitals) return inventory(record, resume)
  const chest = station === 'chest' ? (record.chests[key] ??= Array(27).fill(null)) : null
  const update = workshop(
    record,
    station,
    chest,
    resume,
    key,
    () => production.syncFurnace(key),
    (i, all) => ground.toss(player, i, all)
  )
  if (station === 'furnace') {
    // Keep smelting while the player watches the output tray, but leave
    // combat, physics and the world renderer paused behind the menu.
    last = performance.now()
    furnaceTimer = setInterval(() => {
      const now = performance.now()
      if (!document.hidden) {
        production.advance(Math.min(1, (now - last) / 1000))
        update()
      }
      last = now
    }, 100)
  }
}
function death(cause) {
  stop('death')
  ground.onDeath(player)
  save()
  modal(
    'You Died',
    '<p id="cause"></p><p id="recovery"></p><button class="btn green" id="respawn">Respawn</button><button class="btn" id="goHome">Save &amp; Quit</button>',
    null
  )
  $('cause').textContent = cause
  $('recovery').textContent = record.keepInventory
    ? 'Your items will stay with you.'
    : record.pack.some(Boolean)
      ? 'All lost pack slots are in use. Your items will stay with you.'
      : record.lostPacks.length
        ? 'Follow the gold arrow and walk up to your pack to recover your items.'
        : 'Your backpack was empty.'
  $('respawn').onclick = () => {
    const w = record
    w.player = safeSpawn(w)
    w.vitals = newVitals()
    w.peakY = null
    quit()
    start(w)
  }
  $('goHome').onclick = () => saveAndQuit(() => death(cause))
}
async function save() {
  if (!world || !player) return false
  record.player = player.snapshot()
  if (vitals) record.peakY = vitals.peakY
  const current = record
  try {
    await saveWorld(current)
    if (current === record) saveFailed = false
    return true
  } catch {
    if (current === record && !saveFailed) {
      saveFailed = true
      notify('Storage unavailable. Use Save & Quit to export a backup.')
    }
    return false
  }
}
async function saveAndQuit(back) {
  if (saving) return
  const screen = mode,
    current = record
  saving = true
  const ok = await save()
  saving = false
  if (mode !== screen || current !== record) return
  if (ok) return quit()
  modal(
    'Save failed',
    '<p>This browser could not save your world. Export a file and use My Worlds → Import to play again.</p><button id="backup" class="btn green">Export World</button><button id="leave" class="btn danger">Discard &amp; Quit</button><button id="back" class="btn">Back</button>',
    back
  )
  $('backup').onclick = () => download(current)
  $('leave').onclick = quit
}
function quit() {
  stop('title')
  animals?.dispose()
  animals = null
  duskView?.dispose()
  duskView = night = null
  encounterHud(null)
  world?.dispose()
  world = record = player = vitals = production = ground = weather = null
  meters(null)
  if (view) view.world = null
  close()
  $('home').hidden = false
  canvas.hidden = true
}
// Prepare the new renderer while the simulation is paused. Keep the old
// chunks until the switch succeeds, even when browser storage is blocked.
function applyGraphics() {
  scale = settings.scale / 100
  if (!!view.lite === (settings.compatibility || graphicsFailed)) return pause()
  let next, candidate
  const failed = (error) => {
    if (mode !== 'switching') return
    console.warn('Graphics switch failed', error)
    candidate?.dispose()
    if (next && next !== view) next.world = null
    setCompatibility(!!view.lite)
    mode = 'pause'
    pause()
    notify('Could not switch graphics. Your world is still open.')
  }
  mode = 'switching'
  modal('Switching graphics', '<progress id="progress" max="1" value="0"></progress>', null)
  try {
    next = selectView()
    if (next === view) {
      mode = 'pause'
      pause()
      notify('WebGL 2 unavailable · Compatibility mode is active')
      return
    }
    if (next.lite) next.canvas.hidden = true
    next.resize(scale, settings.fov)
    candidate = next.load(record, failed)
    candidate.move(player.x, player.z, settings.distance, player.eyeY)
  } catch (error) {
    return failed(error)
  }
  function ready() {
    if (mode !== 'switching') return
    const progress = candidate.progress()
    $('progress').value = progress
    if (progress < 1) return requestAnimationFrame(ready)
    candidate.onError = world.onError
    animals?.dispose()
    animals = null
    duskView?.dispose()
    duskView = null
    world.dispose()
    view.world = null
    view = next
    world = candidate
    weather = new Weather(record, world, view.lite)
    if (vitals) {
      production.world = ground.world = night.world = world
      production.weather = weather
    }
    mode = 'pause'
    pause()
  }
  ready()
}
function pause() {
  if (!active() && mode !== 'pause') return
  if (active()) save()
  stop('pause')
  modal(
    'Game Paused',
    `<p id="worldTitle"></p>
    ${weatherReport(forecast(record, player.y))}
    <button class="btn green" id="resume">Resume</button>
    <button class="btn" id="bag">Inventory</button>
    <div class="row"><button class="btn" id="prefs">Settings</button><button class="btn" id="guide">Controls</button></div>
    <button class="btn" id="exit">Save &amp; Quit</button>`,
    resume
  )
  $('worldTitle').textContent = record.name + ' · ' + modeName(record)
  $('resume').onclick = resume
  $('bag').onclick = () => bag()
  $('prefs').onclick = () => options(applyGraphics, record, graphicsFailed)
  $('guide').onclick = () => controls(pause)
  $('exit').onclick = () => saveAndQuit(pause)
}
$('pause').onclick = pause
window.addEventListener('keydown', (e) => {
  if (e.repeat || e.defaultPrevented) return
  if (e.code === 'Escape') {
    if (active()) pause()
    else escapeMenu()
  } else if (mode === 'bag' && e.code === 'KeyE' && document.activeElement?.tagName !== 'INPUT') {
    resume()
  }
})
window.addEventListener('pagehide', () => {
  if (world) save()
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden && active()) pause()
  else if (mode === 'bag') {
    last = performance.now()
    if (document.hidden) save()
  }
})
setInterval(() => {
  if (active() || mode === 'bag') save()
}, 15000)

async function start(data) {
  if (mode !== 'title' || !data) return
  mode = 'loading'
  saveFailed = false
  modal(
    'Growing the world',
    '<progress id="progress" max="1" value="0"></progress><p id="loading"></p>',
    quit
  )
  $('loading').textContent = data.name
  record = data
  const fail = (error) => {
    if (record !== data) return
    console.error(error)
    quit()
    modal(
      'Could not load world',
      '<p id="reason"></p><button class="btn" id="back">Back</button>',
      close
    )
    $('reason').textContent =
      error?.message || 'Try Settings → Compatibility mode, or open the game in a full browser.'
  }
  try {
    await atlasReady
    if (record !== data) return
    view = selectView()
    scale = settings.scale / 100
    resize()
    world = view.load(record, fail)
    player = new Player(record.player || safeSpawn(record))
    weather = new Weather(record, world, view.lite)
    if (record.mode === 'survival') {
      production = new Production(record, world, weather)
      ground = new GroundItems(record, world)
      vitals = new Vitals(record.vitals)
      night = new Night(record, world)
      vitals.peakY = record.peakY ?? null
      player.flying = false
    }
    world.move(player.x, player.z, settings.distance, player.eyeY)
    const loading = () => {
      if (record !== data) return
      const progress = world.progress()
      $('progress').value = progress
      if (progress < 1) {
        frameId = requestAnimationFrame(loading)
        return
      }
      try {
        resume()
        if (vitals && record.vitals.health === 0) return death('You died.')
        if (vitals && !record.player && !(settings.hostiles && nightTime(record.time)))
          notify('Hold Break on a log, then open Inventory.')
        else if (view.lite && !record.lostPacks?.length)
          notify('Compatibility mode · Short view distance')
      } catch (error) {
        fail(error)
        return
      }
      if (!record.player) {
        $('hint').textContent = vitals
          ? 'WASD  Move    ·    E  Craft    ·    Esc  Pause'
          : 'WASD  Move    ·    E  Inventory    ·    F  Fly    ·    Esc  Pause'
        hintTimer = setTimeout(() => ($('hint').textContent = ''), 6500)
      }
      save()
    }
    loading()
  } catch (error) {
    fail(error)
  }
}
bindMenu(start)
if (!globalThis.mossvaleAssets && 'serviceWorker' in navigator) {
  navigator.serviceWorker
    .register('./sw.js')
    .catch((error) => console.warn('Offline cache unavailable', error))
}
