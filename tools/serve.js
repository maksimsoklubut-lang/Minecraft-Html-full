import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.png': 'image/png',
  '.ogg': 'audio/ogg',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp'
}
const port = Number(process.env.PORT || 8080)
const host = process.env.HOST || '127.0.0.1'
createServer(async (req, res) => {
  try {
    let path = new URL(req.url, 'http://localhost').pathname
    if (path === '/') path = '/index.html'
    if (
      !/^\/(index\.html|main\.js|touch\.css|furnace\.css|loot\.css|style\.css|sw\.js|(src|vendor|assets)\/[\w./-]+)$/.test(
        path
      ) ||
      !types[extname(path)]
    )
      throw Error()
    const file = await readFile(new URL('..' + path, import.meta.url))
    res.writeHead(200, { 'Content-Type': types[extname(path)], 'Cache-Control': 'no-cache' })
    res.end(file)
  } catch {
    res.writeHead(404)
    res.end('Not found')
  }
}).listen(port, host, () => console.log('Mossvale at http://' + host + ':' + port))
