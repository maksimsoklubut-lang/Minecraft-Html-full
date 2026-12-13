// Assemble a self-contained HTML edition with the same ES modules. This
// project's static imports form an acyclic graph. Each module becomes a
// Blob URL after its dependencies have been resolved, including the worker.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { posix } from 'node:path'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url))
const text = (path) => read(path).toString()
const data = (path, type) => 'data:' + type + ';base64,' + read(path).toString('base64')
const quote = (value) => JSON.stringify(value).replaceAll('<', '\\u003c')

const assets = { 'atlas.png': data('assets/atlas.png', 'image/png') }
for (const file of readdirSync(new URL('../assets/audio/', import.meta.url))) {
  assets['audio/' + file] = data('assets/audio/' + file, 'audio/ogg')
}
const code = [
  'globalThis.mossvaleAssets=' + quote(assets),
  'const scripts={}',
  'function moduleURL(source){return URL.createObjectURL(new Blob([source],{type:"text/javascript"}))}'
]
const seen = new Set()
function embed(path) {
  if (seen.has(path)) return
  seen.add(path)
  const source = text(path)
  const pattern = /\bfrom\s*["'](\.{1,2}\/[^"']+\.js)["']/g
  const parts = []
  let cursor = 0
  for (const match of source.matchAll(pattern)) {
    const dep = posix.join(posix.dirname(path), match[1])
    embed(dep)
    const start = match.index + match[0].indexOf(match[1])
    parts.push(quote(source.slice(cursor, start)), 'scripts[' + quote(dep) + ']')
    cursor = start + match[1].length
  }
  parts.push(quote(source.slice(cursor)))
  code.push('scripts[' + quote(path) + ']=moduleURL(' + parts.join('+') + ')')
}
embed('src/worker.js')
embed('main.js')
code.push('globalThis.mossvaleWorker=scripts["src/worker.js"]', 'await import(scripts["main.js"])')
const css = (text('style.css') + text('touch.css') + text('furnace.css') + text('loot.css'))
  .replace('./vendor/ui.woff2', data('vendor/ui.woff2', 'font/woff2'))
  .replace('./assets/valley.webp', data('assets/valley.webp', 'image/webp'))
const html = text('index.html')
  .replace(/<link[^>]+(?:preload|stylesheet)[^>]*>/g, '')
  .replace('./assets/mark.svg', data('assets/mark.svg', 'image/svg+xml'))
  .replace('./assets/title.svg', data('assets/title.svg', 'image/svg+xml'))
  .replace('</head>', () => '<style>' + css + '</style></head>')
  .replace(
    /<script[^>]+main\.js[^>]*><\/script>/,
    () => '<script type="module">' + code.join(';\n') + '</script>'
  )
const credits = ['three', 'jersey'].map((name) => text('vendor/' + name + '.LICENSE')).join('\n')
writeFileSync(
  process.argv[2] || 'Mossvale.html',
  html + '\n<!--\n' + credits.replaceAll('--', '- -') + '-->'
)
