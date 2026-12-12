import { LiteView } from './src/lite-view.js'
import { View } from './src/view.js'
import { Player } from './src/player.js'
import { surface } from './src/terrain.js'
import { Wildlife } from './src/wildlife.js'
import { blocks, icon, atlasReady } from './src/blocks.js'
import { setupInput } from './src/input.js'
import { play } from './src/audio.js'
import { saveWorld } from './src/saves.js'
import {
  $,
  bindMenu,
  modal,
  close,
  escapeMenu,
  settings,
  options,
  controls,
  inventory,
  slots,
  notify
} from './src/menu.js'

const canvas = $('game')
let view, world, record, player, animals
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
      if (liteView) liteView.canvas.hidden = true
      return webView
    } catch (error) {
      graphicsFailed = true
      console.warn('Using software graphics.', error)
    }
  }
  liteView ??= new LiteView(canvas)
  liteView.canvas.hidden = false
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
let saving = false

function look(dx, dy) {
  player.look((dx * settings.sensitivity) / 100, (dy * settings.sensitivity) / 100)
}
const active = () => mode === 'game'
const input = setupInput(canvas, {
  active,
  look,
  pause,
  action,
  slot,
  inventory: bag,
  cycle: (direction) => slot((record.slot + direction + 9) % 9),
  flight: () => {
    player.toggleFlight()
    notify(player.flying ? 'Flight enabled' : 'Flight disabled')
  },
  debug: () => {
    $('stats').hidden = !$('stats').hidden
  }
})
const selected = () => record.hotbar[record.slot]
const plant = (id) => id === 23 || id === 24 || id === 25 || id === 30
function slot(index, silent = false) {
  record.slot = index
  slots($('hotbar'), record, slot)
  const id = selected()
  $('held').replaceChildren(icon(id))
  clearTimeout(handTimer)
  $('item').textContent = silent ? '' : blocks[id].name
  handTimer = setTimeout(() => ($('item').textContent = ''), 1350)
}
function target() {
  return player.pick(world.get, selected() === 6)
}
function action(kind) {
  const hit = target()
  if (!hit) return
  let { x, y, z, id, nx, ny, nz } = hit
  if (kind === 'pick') {
    const existing = record.hotbar.indexOf(id)
    if (existing < 0) record.hotbar[record.slot] = id
    slot(existing < 0 ? record.slot : existing)
    return
  }
  if (kind === 'break') {
    if (y === 0) return
    if (!world.set(x, y, z, 0)) return
    if (plant(world.get(x, y + 1, z))) world.set(x, y + 1, z, 0)
    play('break', id)
    view.scatter?.(hit, elapsed)
  } else {
    if (!plant(id)) {
      x += nx
      y += ny
      z += nz
    }
    const there = world.get(x, y, z)
    id = selected()
    if (there !== 0 && there !== 6 && !plant(there)) return
    if (plant(id)) {
      const ground = world.get(x, y - 1, z)
      if (!ground || plant(ground) || ground === 6) return
    } else if (id !== 6 && player.overlaps(x, y, z)) return
    if (!world.set(x, y, z, id)) return
    play('place', id)
  }
  $('held').animate?.(
    [
      { transform: 'rotate(-9deg)' },
      { transform: 'translate(-35%,-20%) rotate(-36deg)' },
      { transform: 'rotate(-9deg)' }
    ],
    { duration: 180 }
  )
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
      'Seed ' + record.seed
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
function frame(now) {
  if (!active()) return
  const dt = Math.max(0, (now - last) / 1000)
  last = now
  sample(dt)
  const step = Math.min(0.1, dt)
  elapsed += step
  if (settings.dayCycle) record.time = (record.time + step / 1200) % 1
  player.tick(step, input.read(), world.get, play)
  world.move(player.x, player.z, settings.distance, player.eyeY)
  animals?.update(step, player, world.get, light)
  light = view.draw(player, target(), record.time, elapsed, settings.distance, settings.clouds)
  frameId = requestAnimationFrame(frame)
}
function resume() {
  close()
  mode = 'game'
  $('hud').hidden = false
  $('home').hidden = true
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
  mode = next
  cancelAnimationFrame(frameId)
  input.reset()
  $('hud').hidden = true
  clearTimeout(hintTimer)
  $('hint').textContent = ''
}
function bag() {
  if (!active()) return
  stop('bag')
  inventory(record, resume)
}
async function save() {
  if (!world || !player) return false
  record.player = player.snapshot()
  try {
    await saveWorld(record)
    return true
  } catch {
    notify('Could not save. Check browser storage.')
    return false
  }
}
function quit() {
  stop('title')
  animals?.dispose()
  animals = null
  world?.dispose()
  world = record = player = null
  if (view) view.world = null
  close()
  $('home').hidden = false
  canvas.hidden = true
}
function pause() {
  if (!active() && mode !== 'pause') return
  if (active()) save()
  stop('pause')
  modal(
    'Game Paused',
    `<p id="worldTitle"></p>
    <button class="btn green" id="resume">Resume</button>
    <button class="btn" id="bag">Inventory</button>
    <div class="row"><button class="btn" id="prefs">Settings</button><button class="btn" id="guide">Controls</button></div>
    <button class="btn" id="exit">Save &amp; Quit</button>`,
    resume
  )
  $('worldTitle').textContent = record.name + ' · Creative'
  $('resume').onclick = resume
  $('bag').onclick = () => {
    mode = 'bag'
    inventory(record, resume)
  }
  $('prefs').onclick = () =>
    options(() => {
      scale = settings.scale / 100
      pause()
    })
  $('guide').onclick = () => controls(pause)
  $('exit').onclick = async () => {
    if (saving) return
    saving = true
    const ok = await save()
    saving = false
    if (mode !== 'pause') return
    if (ok) quit()
    else {
      modal(
        'Save failed',
        '<p>Leave without saving your last changes?</p><button id="leave" class="btn danger">Discard &amp; Quit</button><button id="back" class="btn">Back</button>',
        pause
      )
      $('leave').onclick = quit
    }
  }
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
})
setInterval(() => {
  if (active()) save()
}, 15000)

async function start(data) {
  if (mode !== 'title' || !data) return
  mode = 'loading'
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
    player = new Player(
      record.player || { y: surface(record.seed, 0, 0, record.flat) + 1, pitch: -0.19 }
    )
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
        if (view.lite) notify('Compatibility mode · Short view distance')
      } catch (error) {
        fail(error)
        return
      }
      if (!record.player) {
        $('hint').textContent = 'WASD  Move    ·    E  Inventory    ·    F  Fly    ·    Esc  Pause'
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
