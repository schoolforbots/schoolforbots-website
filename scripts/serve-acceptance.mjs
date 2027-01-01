// Serves a built site for looking at the campus music by hand or by script, with what a real host has (ETag, 304,
// ranges) and what it has not: the school's clock in the visitor's browser, broken music on request, and a record of
// every download of the music. Only for this computer; no part of the build.
//
//   node scripts/serve-acceptance.mjs --port 4321 --school http://127.0.0.1:18084
//   node scripts/serve-acceptance.mjs --dist ../other/dist --port 4322     # another build, by the device's own clock
//
// --dist    the folder to serve (dist/). The files on disk are never changed; their SHA-256 are printed at the start.
// --port    where to listen (4321), on localhost and 127.0.0.1 only.
// --school  a school with a clock that can be set (the server's `npm run dev:observer`). Whenever a page is opened its
//           time is read, and a line at the very front of the page moves `Date` as far. So set the clock first, then
//           open the page anew: a page that is open, or comes back from the browser's cache, keeps the old one.
// --log     also writes the record to this file, a line of JSON each.
//
// Commands, a line each, typed here or sent as the body of POST /__acceptance (which no page of the site asks for):
//   fault <piece> <kind>   piece: a file's name or the start of it (easy, gymno), or all. kind:
//     404                  not there
//     damaged              the right length, wrong in the middle
//     silent               no answer at all
//     half                 half of it, then nothing more
//     slow <KB per second> data all the time, but slowly: `fault all slow 25`
//     ok                   as it should be again
//   log                    the downloads of the music so far, and how much of each file in all; `log clear` forgets them
//   status, help, stop
//
// In the record `asked` is when a request came, `sent` when the last byte was handed to the system, and `received` when
// the browser had taken it all and hung up: every download has a connection of its own, so the two can be told apart.
// `bytes` counts what was written of the body. `complete` is false for one the browser gave up. Times are the
// computer's own; `school` is the same moment by the school's clock.
import { createHash } from 'node:crypto'
import { appendFileSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize, relative, resolve, sep } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
}
const KINDS = ['ok', '404', 'damaged', 'silent', 'half', 'slow']
const CHUNK = 16 * 1024
const HELP = 'fault <piece|all> <404|damaged|silent|half|slow KB/s|ok>, log, log clear, status, help, stop'

/** Moves the page's clock, before anything of the page runs. Timers and performance.now() go on as they are. */
const clockScript = (ms) =>
  `<script>{const now=()=>D.now()+${ms},D=Date;globalThis.Date=new Proxy(D,{construct:(d,a,t)=>Reflect.construct(d,a.length?a:[now()],t),apply:()=>new D(now()).toString(),get:(d,k)=>k==='now'?now:Reflect.get(d,k)})}</script>`

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const wait = (ms) => new Promise((go) => setTimeout(go, ms))

/** @param {{ dist: string, port?: number, school?: string, log?: string, print?: (line: string) => void }} options */
export async function serveAcceptance({ dist, port = 4321, school, log: logFile, print = () => {} }) {
  const root = realpathSync(dist)
  const files = new Map()
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue
    const file = join(entry.parentPath, entry.name)
    files.set('/' + relative(root, file).split(sep).join('/'), sha256(readFileSync(file)))
  }
  const music = [...files.keys()].filter((path) => path.endsWith('.mp3'))
  const faults = new Map(music.map((path) => [path, { kind: 'ok' }]))
  let record = []
  let offset = 0

  /** How far the school's clock is ahead of this computer's. */
  async function readClock() {
    if (!school) return 0
    const from = Date.now()
    const answer = await fetch(new URL('/v1/observer/environment', school), { signal: AbortSignal.timeout(3000) })
    const { serverNow } = await answer.json()
    if (!Number.isFinite(serverNow)) throw new Error('no time in the answer')
    return Math.round(serverNow - (from + Date.now()) / 2)
  }
  const at = (ms) => ({ at: new Date(ms).toISOString(), school: new Date(ms + offset).toISOString() })
  function note(entry) {
    record.push(entry)
    const line = JSON.stringify(entry)
    print(line)
    if (logFile) appendFileSync(logFile, line + '\n')
  }

  async function sendMusic(req, res, path) {
    const asked = Date.now()
    const fault = faults.get(path)
    const entry = {
      file: path.split('/').at(-1), asked: at(asked), fault: fault.kind, range: req.headers.range ?? null,
      status: 0, bytes: 0, sent: null, received: null, complete: false,
    }
    const { socket } = res
    socket.once('close', () => {
      if (entry.sent) Object.assign(entry, { received: at(Date.now()), complete: !socket.errored })
      note(entry)
    })
    res.setHeader('Connection', 'close')
    if (fault.kind === 'silent') return
    const head = (status, headers) => res.writeHead((entry.status = status), headers)
    if (fault.kind === '404') {
      head(404, { 'Cache-Control': 'no-store' })
      entry.sent = at(Date.now())
      return res.end()
    }
    let body = readFileSync(join(root, path))
    const etag = `"${files.get(path)}"`
    const whole = { 'Content-Type': TYPES['.mp3'], 'Accept-Ranges': 'bytes', ETag: etag, 'Cache-Control': 'public, max-age=0, must-revalidate' }
    if (fault.kind === 'damaged') {
      body = Buffer.from(body)
      const middle = body.length >> 1
      for (let i = middle; i < Math.min(middle + 4096, body.length); i++) body[i] ^= 0x5a
      // Never kept, and never taken for the good one.
      delete whole.ETag
      delete whole['Accept-Ranges']
      whole['Cache-Control'] = 'no-store'
    } else if (req.headers['if-none-match']?.split(/,\s*/).some((tag) => tag.replace(/^W\//, '') === etag)) {
      head(304, whole)
      entry.sent = at(Date.now())
      return res.end()
    }
    const { length } = body
    const range = fault.kind !== 'damaged' && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '')
    const same = !req.headers['if-range'] || req.headers['if-range'] === etag
    if (range && same && (range[1] || range[2])) {
      const from = range[1] ? Number(range[1]) : Math.max(0, length - Number(range[2]))
      const to = range[1] && range[2] ? Math.min(Number(range[2]), length - 1) : length - 1
      if (from > to) {
        head(416, { 'Content-Range': `bytes */${length}` })
        entry.sent = at(Date.now())
        return res.end()
      }
      body = body.subarray(from, to + 1)
      head(206, { ...whole, 'Content-Length': body.length, 'Content-Range': `bytes ${from}-${to}/${length}` })
    } else head(200, { ...whole, 'Content-Length': length })
    if (req.method === 'HEAD') return res.end()

    const until = fault.kind === 'half' ? body.length >> 1 : body.length
    let due = performance.now()
    for (let from = 0; from < until && !socket.destroyed; ) {
      // Bytes a second. Once the fault is lifted, what is under way goes on at full speed.
      const rate = fault.kind === 'slow' && faults.get(path).kind === 'slow' ? fault.rate : 0
      const part = body.subarray(from, Math.min(from + (rate ? Math.max(1, Math.round(rate / 10)) : CHUNK), until))
      await new Promise((go) => {
        socket.once('close', go)
        res.write(part, () => (socket.off('close', go), go()))
      })
      if (socket.destroyed) break
      from += part.length
      entry.bytes = from
      if (rate) await wait(Math.max(0, (due += (part.length / rate) * 1000) - performance.now()))
    }
    // Not ended from here: the browser has the length, and hangs up once it has read it all. That is `received`.
    if (!socket.destroyed && fault.kind !== 'half') entry.sent = at(Date.now())
  }

  async function sendFile(req, res, path) {
    const found = files.has(path)
    const file = found ? path : '/404.html'
    const type = TYPES[extname(file)] ?? 'application/octet-stream'
    let body = files.has(file) ? readFileSync(join(root, file)) : Buffer.alloc(0)
    const headers = { 'Content-Type': type, 'Cache-Control': 'public, max-age=0, must-revalidate' }
    if (extname(file) === '.html' && school) {
      offset = await readClock()
      body = Buffer.from(body.toString('utf8').replace(/<head[^>]*>/i, (tag) => tag + clockScript(offset)))
    }
    headers.ETag = `"${sha256(body)}"`
    if (found && req.headers['if-none-match'] === headers.ETag) return res.writeHead(304, headers).end()
    res.writeHead(found ? 200 : 404, { ...headers, 'Content-Length': body.length })
    res.end(req.method === 'HEAD' ? undefined : body)
  }

  const totals = () =>
    Object.fromEntries(
      music.map((path) => {
        const file = path.split('/').at(-1)
        const size = readFileSync(join(root, path)).length
        const bytes = record.filter((r) => r.file === file).reduce((sum, r) => sum + r.bytes, 0)
        return [file, { size, bytes, share: `${((bytes / size) * 100).toFixed(1)}%` }]
      }),
    )

  /** One command; what to answer. */
  function command(line) {
    const [word, ...rest] = line.trim().split(/\s+/)
    if (word === 'fault') {
      const [which = '', kind = '', rate] = rest
      const paths = music.filter((path) => which === 'all' || (which && path.split('/').at(-1).startsWith(which)))
      const speed = Number(rate) * 1000
      if (!paths.length) return { error: `no such piece: ${which}`, pieces: music }
      if (!KINDS.includes(kind) || (kind === 'slow' && !(speed > 0))) return { error: HELP }
      for (const path of paths) faults.set(path, kind === 'slow' ? { kind, rate: speed } : { kind })
      return { faults: Object.fromEntries(faults) }
    }
    if (word === 'log') {
      if (rest[0] === 'clear') record = []
      return { downloads: record, totals: totals() }
    }
    if (word === 'status') return { dist: root, school: school ?? null, clockAheadMs: offset, faults: Object.fromEntries(faults), totals: totals() }
    if (word === 'stop') {
      setTimeout(close, 50)
      return { stopping: true }
    }
    return { help: HELP }
  }

  const server = createServer(async (req, res) => {
    try {
      const { pathname } = new URL(req.url, 'http://localhost')
      if (pathname === '/__acceptance' && req.method === 'POST') {
        // Only from this computer's own tools: a web page elsewhere always says where it is from.
        if (req.headers.origin) return res.writeHead(403).end()
        let text = ''
        for await (const part of req) text += part
        const answer = text.split('\n').filter((line) => line.trim()).map(command)
        res.writeHead(200, { 'Content-Type': TYPES['.json'] })
        return res.end(JSON.stringify(answer.length === 1 ? answer[0] : answer, null, 2) + '\n')
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end()
      const path = normalize(decodeURIComponent(pathname)).split(sep).join('/')
      const file = path.endsWith('/') ? path + 'index.html' : path
      if (!files.has(file) && files.has(file + '/index.html')) return res.writeHead(308, { Location: pathname + '/' }).end()
      if (faults.has(file)) await sendMusic(req, res, file)
      else await sendFile(req, res, file)
    } catch (error) {
      print(JSON.stringify({ error: String(error.message ?? error), url: req.url }))
      if (!res.headersSent) res.writeHead(502, { 'Content-Type': TYPES['.txt'] })
      res.end(`The page cannot be served: ${error.message}. Is the school at ${school} running?`)
    }
  })
  // `localhost` can be either of the computer's two own addresses.
  const second = createServer(server.listeners('request')[0])
  const listen = (on, host) => new Promise((go, fail) => on.once('error', fail).listen(port, host, go))
  await listen(server, '127.0.0.1')
  await listen(second, '::1').catch(() => {})
  function close() {
    for (const on of [server, second]) {
      on.closeAllConnections()
      on.close()
    }
  }
  return { command, close, hashes: files, closed: new Promise((go) => server.once('close', go)) }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const { values } = parseArgs({
    options: { dist: { type: 'string', default: 'dist' }, port: { type: 'string', default: '4321' }, school: { type: 'string' }, log: { type: 'string' } },
  })
  const port = Number(values.port)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('--port wants a port')
  const site = await serveAcceptance({ ...values, port, dist: resolve(values.dist), print: (line) => console.log(line) })
  const pages = [...site.hashes].filter(([path]) => /^\/(live|watch)\/index\.html$|\.mp3$/.test(path))
  const all = sha256([...site.hashes].sort(([a], [b]) => (a < b ? -1 : 1)).map(([path, hash]) => `${hash}  ${path}\n`).join(''))
  for (const [path, hash] of pages) console.log(`${hash}  ${path}`)
  console.log(`${all}  all ${site.hashes.size} files of ${resolve(values.dist)}`)
  console.log(`http://localhost:${port}/  ${values.school ? `by the clock of ${values.school}` : "by the device's own clock"}`)
  console.log(HELP)
  const input = createInterface({ input: process.stdin, terminal: false })
  input.on('line', (line) => line.trim() && console.log(JSON.stringify(site.command(line), null, 2)))
  process.once('SIGINT', site.close)
  await site.closed
  input.close()
}
