// Runs the site on any machine with Node 20+. Data is kept as JSON files in ./data.
import http from 'node:http'
import { promises as fs, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { createApp } from './core.js'
import { content } from './content.js'

const root = path.dirname(fileURLToPath(import.meta.url))
const dataDir = path.resolve(process.env.DATA_DIR || path.join(root, 'data'))
const port = Number(process.env.PORT || 3000)
const MAX_BODY = 5e6
mkdirSync(dataDir, { recursive: true })

let password = process.env.ADMIN_PASSWORD
if (!password) {
  const f = path.join(dataDir, 'admin-password.txt')
  if (!existsSync(f)) writeFileSync(f, randomBytes(6).toString('hex'), { mode: 0o600 })
  password = readFileSync(f, 'utf8').trim()
  console.log(`Admin password: ${password}  (set ADMIN_PASSWORD to choose your own)`)
}

const file = k => path.join(dataDir, k + '.json')
const store = {
  async get(k) {
    try { return JSON.parse(await fs.readFile(file(k), 'utf8')) }
    catch (e) { if (e.code === 'ENOENT') return null; throw e }
  },
  async set(k, v) {
    await fs.mkdir(path.dirname(file(k)), { recursive: true })
    const tmp = `${file(k)}.${randomBytes(4).toString('hex')}.tmp`
    await fs.writeFile(tmp, JSON.stringify(v))
    await fs.rename(tmp, file(k))
  },
  async setNew(k, v) {
    await fs.mkdir(path.dirname(file(k)), { recursive: true })
    try { await fs.writeFile(file(k), JSON.stringify(v), { flag: 'wx' }); return true }
    catch (e) { if (e.code === 'EEXIST') return false; throw e }
  },
  del: k => fs.rm(file(k), { force: true }),
  async keys(prefix) {
    const dir = prefix.replace(/\/$/, '')
    try {
      return (await fs.readdir(path.join(dataDir, dir)))
        .filter(f => f.endsWith('.json')).map(f => `${dir}/${f.slice(0, -5)}`)
    } catch (e) { if (e.code === 'ENOENT') return []; throw e }
  }
}

const app = createApp({ store, password, content })
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost')
    if (url.pathname.startsWith('/api/')) {
      const chunks = []
      let size = 0
      for await (const c of req) {
        if ((size += c.length) > MAX_BODY) {
          res.writeHead(413, { 'content-type': 'application/json', connection: 'close' })
          return res.end('{"error":"حجم البيانات كبير جداً"}')
        }
        chunks.push(c)
      }
      const r = await app(new Request(url, {
        method: req.method,
        headers: { authorization: req.headers.authorization || '' },
        body: req.method === 'POST' ? Buffer.concat(chunks) : undefined
      }), req.socket.remoteAddress)
      res.writeHead(r.status, Object.fromEntries(r.headers))
      return res.end(await r.text())
    }
    const name = url.pathname === '/' ? 'index.html' : path.basename(url.pathname)
    const body = await fs.readFile(path.join(root, 'public', name))
    res.writeHead(200, {
      'content-type': (types[path.extname(name)] || 'application/octet-stream') + '; charset=utf-8',
      'x-frame-options': 'DENY', 'x-content-type-options': 'nosniff', 'cache-control': 'no-cache'
    })
    res.end(body)
  } catch (e) {
    const missing = e.code === 'ENOENT' || e.code === 'EISDIR'
    if (!missing) console.error(e)
    if (!res.headersSent) res.writeHead(missing ? 404 : 500)
    res.end()
  }
}).listen(port, () => console.log(`http://localhost:${port}`))
