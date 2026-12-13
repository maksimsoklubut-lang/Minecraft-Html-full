const keys = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'Space',
  'KeyF',
  'KeyE',
  'KeyQ',
  'F3',
  'ShiftLeft',
  'ShiftRight',
  'ControlLeft',
  'ControlRight'
])

const glyphs = {
  break: 'M1 1h6v3H5v2h2v2H5v2H3v3H1zM9 1h4v12H5v-2h2V9h2V5H7V4h2z',
  place: 'M1 1h12v12H1z M6 3v3H3v2h3v3h2V8h3V6H8V3z',
  jump: 'M1 6h2V4h2V2h4v2h2v2h2v2H9v5H5V8H1z',
  down: 'M1 8h2v2h2v2h4v-2h2V8h2V6H9V1H5v5H1z',
  flight: 'M1 2h12v2H9v2H7v2H5v2H3v2H1zM7 10h6v2H7zM9 7h4v2H9z',
  inventory: 'M1 3h3V1h6v2h3v10H1zM6 3h2V2H6zM3 8v3h1V9h6v2h1V8z'
}

function button(action, label) {
  return `<button type="button" data-action="${action}"><svg aria-hidden="true"
    viewBox="0 0 14 14"><path fill="currentColor" fill-rule="evenodd"
    d="${glyphs[action]}"/></svg>${label}</button>`
}

export function setupInput(canvas, callbacks) {
  const ui = document.getElementById('touch')
  ui.innerHTML = `
    <div class="touch-tools">${button('flight', 'Fly')}${button('inventory', 'Inventory')}</div>
    <div class="touch-actions">
      ${button('break', 'Break')}${button('place', 'Place')}
      ${button('down', 'Down')}${button('jump', 'Jump')}
    </div>
    <div class="touch-stick" data-action="stick" aria-label="Move">
      <i></i><i></i><i></i><i></i><b></b>
    </div>`
  const stick = ui.querySelector('.touch-stick')
  const knob = stick.querySelector('b')
  const coarse = matchMedia('(pointer: coarse)')
  ui.classList.toggle('touch-on', coarse.matches)
  coarse.addEventListener('change', () => ui.classList.toggle('touch-on', coarse.matches))
  const held = new Set()
  const pointers = new Map()
  let forward = 0,
    right = 0,
    lastSpace = -Infinity,
    locked = false
  function pressed(action) {
    for (const p of pointers.values()) if (p.action === action) return true
    return false
  }

  function read() {
    return {
      forward: forward + held.has('KeyW') - held.has('KeyS'),
      right: right + held.has('KeyD') - held.has('KeyA'),
      jump: held.has('Space') || pressed('jump'),
      down: held.has('ShiftLeft') || held.has('ShiftRight') || pressed('down'),
      sprint: held.has('ControlLeft') || held.has('ControlRight') || forward > 0.94
    }
  }

  window.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || !callbacks.active() || e.metaKey || e.altKey) return
    const slot = /^Digit[1-9]$/.test(e.code)
    if (!slot && !keys.has(e.code)) return
    e.preventDefault()
    if (e.repeat || held.has(e.code)) return
    held.add(e.code)
    if (slot) callbacks.slot(Number(e.code.slice(-1)) - 1)
    if (e.code === 'KeyE') callbacks.inventory()
    if (e.code === 'KeyQ') callbacks.drop(e.shiftKey)
    if (e.code === 'KeyF') callbacks.flight()
    if (e.code === 'F3') callbacks.debug()
    if (e.code === 'Space') {
      const now = performance.now()
      if (now - lastSpace < 300) {
        callbacks.flight()
        lastSpace = -Infinity
      } else lastSpace = now
    }
  })
  window.addEventListener('keyup', (e) => held.delete(e.code))
  window.addEventListener(
    'wheel',
    (e) => {
      if (!callbacks.active() || !e.deltaY) return
      e.preventDefault()
      callbacks.cycle(Math.sign(e.deltaY))
    },
    { passive: false }
  )

  function lock() {
    if (coarse.matches || locked || !canvas.requestPointerLock) return
    // The fallback works without pointer lock in embeds or after a denial.
    try {
      canvas.requestPointerLock()?.catch(() => {})
    } catch {}
  }

  document.addEventListener('pointerlockchange', () => {
    const wasLocked = locked
    locked = document.pointerLockElement === canvas
    if (locked && !callbacks.active()) reset()
    else if (!locked && wasLocked && callbacks.active()) callbacks.pause()
  })
  document.addEventListener('mousemove', (e) => {
    if (locked && callbacks.active()) callbacks.look(e.movementX * 0.0024, e.movementY * 0.0024)
  })
  window.addEventListener('blur', () => {
    reset()
    if (callbacks.active()) callbacks.pause()
  })

  function updateStick(e) {
    const rect = stick.getBoundingClientRect()
    const x = e.clientX - rect.x - rect.width / 2
    const y = e.clientY - rect.y - rect.height / 2
    const radius = rect.width * 0.32
    const distance = Math.hypot(x, y)
    const scale = distance < radius * 0.12 ? 0 : 1 / Math.max(distance, radius)
    right = x * scale
    forward = -y * scale
    knob.style.transform = `translate(${right * radius}px,${-forward * radius}px)`
  }

  function repeat(p, delay = 320) {
    p.timer = setTimeout(() => {
      if (!callbacks.active()) return
      callbacks.action(p.action, true)
      if (pointers.has(p.id)) repeat(p, 165)
    }, delay)
  }

  function begin(e) {
    if (!callbacks.active()) return
    const touch = e.pointerType === 'touch'
    if (touch) ui.classList.add('touch-on')
    const control = e.target.closest('[data-action]')
    const mouse = ['break', 'pick', 'place'][e.button]
    const action = control ? control.dataset.action : touch ? 'look' : mouse
    if (!action || (action === 'stick' && pressed('stick'))) return
    e.preventDefault()
    if (action === 'inventory') return callbacks.inventory()
    if (action === 'flight') return callbacks.flight()
    // On the first click after closing a panel the browser can already
    // own the pointer before the queued pointerlockchange event arrives.
    const pointerLock = document.pointerLockElement
    const p = {
      id: e.pointerId,
      action,
      control,
      x: e.clientX,
      y: e.clientY,
      pending: !touch && !control && pointerLock !== canvas
    }
    pointers.set(p.id, p)
    if (!pointerLock) (control || canvas).setPointerCapture(e.pointerId)
    control?.classList.add('pressed')
    if (action === 'stick') updateStick(e)
    if (!p.pending && ['break', 'place', 'pick'].includes(action)) {
      if (action !== 'pick') repeat(p)
      callbacks.action(action)
    }
  }

  function move(e) {
    const p = pointers.get(e.pointerId)
    if (!p || !callbacks.active()) return
    if (p.action === 'stick') return updateStick(e)
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y
    if (p.pending && Math.hypot(dx, dy) > 4) {
      p.action = 'look'
      p.pending = false
    }
    if (p.action === 'look') {
      const sensitivity = e.pointerType === 'touch' ? 0.005 : 0.003
      callbacks.look(dx * sensitivity, dy * sensitivity)
      p.x = e.clientX
      p.y = e.clientY
    }
  }

  function release(id, clicked = false) {
    const p = pointers.get(id)
    if (!p) return
    clearTimeout(p.timer)
    pointers.delete(id)
    if (!pressed(p.action)) p.control?.classList.remove('pressed')
    if (p.action === 'stick') {
      forward = right = 0
      knob.style.transform = ''
    }
    if (clicked && p.pending && callbacks.active()) callbacks.action(p.action)
    else if (p.action === 'break' && !pressed('break')) callbacks.cancelBreak?.()
  }

  canvas.style.touchAction = 'none'
  canvas.addEventListener('contextmenu', (e) => e.preventDefault())
  canvas.addEventListener('pointerdown', begin)
  ui.addEventListener('pointerdown', begin)
  // Pointerdown may replace the whole HUD with a workshop. Suppress the
  // synthetic touch click that would otherwise craft whatever is underneath.
  ui.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false })
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', (e) => release(e.pointerId, true))
  window.addEventListener('pointercancel', (e) => release(e.pointerId))
  window.addEventListener('lostpointercapture', (e) => release(e.pointerId))

  function reset() {
    held.clear()
    lastSpace = -Infinity
    for (const id of pointers.keys()) release(id)
    locked = false
    if (document.pointerLockElement === canvas) document.exitPointerLock()
  }
  const useLabel = ui.querySelector('[data-action=place]').lastChild
  function setUse(label) {
    if (useLabel.nodeValue !== label) useLabel.nodeValue = label
  }
  const attackButton = ui.querySelector('[data-action=break]')
  function setAttack(enabled) {
    attackButton.lastChild.nodeValue = enabled ? 'Attack' : 'Break'
    attackButton.classList.toggle('attack', enabled)
  }
  return { read, reset, lock, setUse, setAttack }
}
