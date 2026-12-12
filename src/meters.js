// Each symbol fits a nine-pixel tile with a one-pixel gutter. Dark outlines
// keep empty containers legible against either a bright sky or a cave wall.
const heart = [
  '.##...##.',
  '#++###++#',
  '#+W+++++#',
  '#++RRRRR#',
  '#RRRRRRS#',
  '.#RRRRS#.',
  '..#RRS#..',
  '...#S#...',
  '....#....'
]
const drumstick = [
  '....####.',
  '...#YWWY#',
  '..#YWYYO#',
  '..#YYYOO#',
  '..#YOOOB#',
  '.##BOBB#.',
  '#WW####..',
  '#WWW#....',
  '.###.....'
]
const bubble = [
  '...###...',
  '..#CCC#..',
  '.#CWWAC#.',
  '.#WAADC#.',
  '.#CAADC#.',
  '..#CCC#..',
  '...###...'
]
const colors = {
  '#': '#261823',
  W: '#fff7d9',
  '+': '#ff7971',
  R: '#fa3448',
  S: '#bc153c',
  Y: '#ffce45',
  O: '#f8871a',
  B: '#ab4e23',
  C: '#90efff',
  A: '#37bfff',
  D: '#2978cd'
}

function row(ctx, sprite, top, value) {
  for (let i = 0; i < 10; i++) {
    const fill = value - 2 * i
    for (let y = 0; y < sprite.length; y++) {
      for (let x = 0; x < sprite[y].length; x++) {
        const pixel = sprite[y][x]
        if (pixel === '.') continue
        const lit = fill >= 2 || (fill === 1 && x < 5)
        ctx.fillStyle = lit || pixel === '#' ? colors[pixel] : '#46353d'
        ctx.fillRect(i * 10 + x, y + top, 1, 1)
      }
    }
  }
}

let canvas, flash
let lastHealth, lastFood, lastAir
function mount() {
  const hud = document.getElementById('hud')
  canvas = document.createElement('canvas')
  canvas.width = 99
  canvas.height = 28
  canvas.id = 'meters'
  canvas.setAttribute('role', 'img')
  canvas.style.cssText = `
    position:absolute; pointer-events:none; image-rendering:pixelated;
    top:calc(14px + env(safe-area-inset-top));
    left:calc(clamp(6px, 4vw - 7px, 16px) + env(safe-area-inset-left));
    width:min(198px, 100vw - 221px - env(safe-area-inset-left) - env(safe-area-inset-right));
    filter:drop-shadow(0 2px 0 #18121d66);`
  flash = document.createElement('div')
  flash.style.cssText = `
    position:absolute; inset:0; pointer-events:none; opacity:0;
    background:radial-gradient(ellipse at center, transparent 48%, #ee20354a 81%, #c202256b);`
  hud.prepend(flash, canvas)
}

export function meters(vitals) {
  if (!vitals) {
    if (canvas && !canvas.hidden) {
      canvas.hidden = true
      lastHealth = undefined
      flash.getAnimations?.().forEach((animation) => animation.cancel())
    }
    return
  }

  const health = Math.ceil(vitals.health)
  const food = Math.ceil(vitals.hunger)
  // Distinguish the first second underwater from a completely full reserve.
  const air = vitals.air < 10 ? Math.ceil(vitals.air) : null
  if (health === lastHealth && food === lastFood && air === lastAir) return

  if (!canvas) mount()
  canvas.hidden = false
  if (health < lastHealth && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    flash.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: 380, easing: 'ease-out' })
  }
  lastHealth = health
  lastFood = food
  lastAir = air
  canvas.setAttribute('aria-label', `Health ${health}/20, hunger ${food}/20, air ${air ?? 10}/10`)
  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  row(ctx, heart, 0, health)
  row(ctx, drumstick, 11, food)
  if (air !== null) row(ctx, bubble, 21, 2 * air)
}
