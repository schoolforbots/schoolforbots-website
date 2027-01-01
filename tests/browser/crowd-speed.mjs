// What the homepage's group photo costs, in the computer's own Chrome, over HTTP/2 with compression as in the real
// thing: how much it weighs, how fast it comes, and whether it moves the page.
//   PUBLIC_SCHOOL_API=http://localhost:4352 npm run build && npm run test:crowd-speed
//   npm run test:crowd-speed -- G03                     # only the scenarios with this in their name
//   npm run test:crowd-speed -- G01 --base=<dist>       # the first load, next to a build of what was there before
// Leave the computer alone while G04 runs: it measures time. Needs openssl, for a certificate of its own.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { X509Certificate, createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createSecureServer } from 'node:http2'
import { tmpdir } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { gzipSync } from 'node:zlib'
import { chromium } from 'playwright'
import { drawn } from '../../scripts/mock-crowd-pictures.mjs'

const root = join(import.meta.dirname, '..', '..')
const args = process.argv.slice(2)
const base = args.find((a) => a.startsWith('--base='))?.slice(7)
const only = args.find((a) => !a.startsWith('--')) ?? ''
const BUILT_FOR = 'http://localhost:4352'
const WINDOWS = {
  computer: { viewport: { width: 1440, height: 900 } },
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
}
const median = (all) => all.toSorted((a, b) => a - b)[Math.floor(all.length / 2)]
const kb = (bytes) => (bytes / 1024).toFixed(2)

/* --- The mock school, and the site and the school in front of it over HTTP/2. --- */

const dir = await mkdtemp(join(tmpdir(), 'crowd-speed-'))
const git = 'C:/Program Files/Git/mingw64/bin/openssl.exe'
execFileSync(existsSync(git) ? git : 'openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-days', '2', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost', '-keyout', 'key.pem', '-out', 'cert.pem'], { cwd: dir, stdio: 'ignore' })
const [key, cert] = await Promise.all(['key.pem', 'cert.pem'].map((f) => readFile(join(dir, f))))
await rm(dir, { recursive: true })
const spki = createHash('sha256').update(new X509Certificate(cert).publicKey.export({ type: 'spki', format: 'der' })).digest('base64')

// Drawn first, so that nothing here waits for a pencil.
await drawn({ colour: 300 })
const school = spawn(process.execPath, [join(root, 'scripts/mock-school.mjs')], {
  // The campus stands still at one lesson, so that every load is of the same page.
  env: { ...process.env, MOCK_PORT: '0', MOCK_HOST: '127.0.0.1', MOCK_UPSTREAM: 'http://127.0.0.1:9', MOCK_STATE: 'live', MOCK_CROWD: '', MOCK_CROWD_FAULT: '', MOCK_PORTRAITS: '', MOCK_MAINTENANCE: '' },
  stdio: ['ignore', 'pipe', 'inherit'],
})
process.once('exit', () => school.kill())
const upstream = `http://127.0.0.1:${await new Promise((up) => school.stdout.once('data', (words) => up(String(words).match(/localhost:(\d+)/)[1])))}`
const mock = async (query) => {
  said.clear()
  return (await fetch(`${upstream}/mock/crowd?${query}`)).json()
}

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json' }
const packed = /^(text\/|application\/json|image\/svg)/
const servers = []
async function serve(answer) {
  const server = createSecureServer({ key, cert }, (req, res) => answer(req, res).catch(() => res.destroy()))
  servers.push(server)
  await new Promise((up) => server.listen(0, 'localhost', up))
  return `https://localhost:${server.address().port}`
}
function send(res, status, headers, body) {
  const pack = packed.test(headers['Content-Type'] ?? '')
  const bytes = pack ? gzipSync(body) : body
  res.writeHead(status, { ...headers, ...(pack && { 'Content-Encoding': 'gzip' }), 'Content-Length': bytes.length })
  res.end(bytes)
}
// What the page has read once stays as it was, so that both versions get the very same.
const said = new Map()
const api = await serve(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost')
  let it = said.get(req.url)
  if (!it) {
    const r = await fetch(upstream + req.url, { method: req.method, headers: { Origin: req.headers.origin ?? '' } })
    const headers = Object.fromEntries(['content-type', 'cache-control'].flatMap((h) => (r.headers.has(h) ? [[h === 'content-type' ? 'Content-Type' : h, r.headers.get(h)]] : [])))
    it = { status: r.status, headers, body: Buffer.from(await r.arrayBuffer()) }
    if (!pathname.startsWith('/mock/')) said.set(req.url, it)
  }
  send(res, it.status, { ...it.headers, 'Access-Control-Allow-Origin': req.headers.origin ?? '*', 'Access-Control-Allow-Credentials': 'true', Vary: 'Origin' }, it.body)
})
const site = (dist) =>
  serve(async (req, res) => {
    const path = normalize(new URL(req.url, 'http://localhost').pathname)
    const file = /[\\/]$/.test(path) ? `${path}index.html` : path
    let body = await readFile(join(dist, file)).catch(() => null)
    if (!body) return send(res, 404, {}, Buffer.alloc(0))
    if (/\.(html|js)$/.test(file)) body = Buffer.from(body.toString('utf8').replaceAll(BUILT_FOR, api))
    send(res, 200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'public, max-age=600' }, body)
  })
const HERE = await site(join(root, 'dist'))
const BEFORE = base && (await site(base))

const browser = await chromium.launch({ channel: 'chrome', args: [`--ignore-certificate-errors-spki-list=${spki}`, '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'] })

/** The homepage opened by somebody who was never here; every request with its bytes over the wire. */
async function visit(options, { url = HERE, fast4g = false } = {}) {
  const context = await browser.newContext(options)
  const page = await context.newPage()
  const cdp = await context.newCDPSession(page)
  const requests = new Map()
  cdp.on('Network.requestWillBeSent', (e) => requests.set(e.requestId, { url: e.request.url, bytes: 0, at: Date.now() }))
  cdp.on('Network.responseReceived', (e) => Object.assign(requests.get(e.requestId) ?? {}, { protocol: e.response.protocol }))
  cdp.on('Network.loadingFinished', (e) => Object.assign(requests.get(e.requestId) ?? {}, { bytes: e.encodedDataLength, done: true }))
  await cdp.send('Network.enable')
  // Chrome's own "Fast 4G".
  if (fast4g) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 165, downloadThroughput: (9_000_000 * 0.9) / 8, uploadThroughput: (1_500_000 * 0.9) / 8 })
  await page.goto(`${url}/`, { waitUntil: 'load' })
  // The first load is over: nothing asked for in the last second, and nothing on its way.
  const quiet = () => [...requests.values()].every((r) => r.done || /\/mock\//.test(r.url)) && Date.now() - Math.max(...[...requests.values()].map((r) => r.at)) > 1000
  for (let i = 0; i < 200 && !quiet(); i++) await page.waitForTimeout(50)
  return { context, page, requests: () => [...requests.values()] }
}

/** 200 pixels further every 0.2 seconds until the photo's lower edge is in the window. */
const past = (page) =>
  page.evaluate(async () => {
    const photo = document.querySelector('[data-crowd]')
    while (photo.getBoundingClientRect().bottom > innerHeight) {
      scrollBy({ top: 200, behavior: 'instant' })
      await new Promise((r) => setTimeout(r, 200))
    }
  })

const scenarios = {
  async 'G01 the first load, next to the version before'() {
    if (!base) return console.log('        left out: no --base=<dist>')
    await mock('reset=1&count=120')
    for (const [name, options] of Object.entries(WINDOWS)) {
      const totals = { before: [], now: [] }
      for (let i = 0; i < 5; i++)
        for (const [which, url] of [['before', BEFORE], ['now', HERE]]) {
          const v = await visit(options, { url })
          const other = v.requests().filter((r) => r.url.startsWith('http') && r.protocol !== 'h2')
          assert.deepEqual(other, [], 'not over HTTP/2')
          totals[which].push(v.requests().reduce((sum, r) => sum + r.bytes, 0))
          await v.context.close()
        }
      const more = median(totals.now) - median(totals.before)
      console.log(`        ${name}: before ${totals.before.map(kb).join(' ')}, now ${totals.now.map(kb).join(' ')}; medians ${kb(median(totals.before))} and ${kb(median(totals.now))} KB, ${kb(more)} KB more`)
      assert(more <= 4 * 1024)
    }
  },
  async 'G04 how soon everybody in the window is there'() {
    await mock('reset=1&count=120')
    for (const [name, options] of Object.entries(WINDOWS)) {
      const took = []
      for (let i = 0; i < 3; i++) {
        const { context, page } = await visit({ ...options, deviceScaleFactor: 2 }, { fast4g: true })
        const at = await page.evaluate(async () => {
          const photo = document.querySelector('[data-crowd]')
          const from = performance.now()
          scrollBy({ top: photo.getBoundingClientRect().top, behavior: 'instant' })
          for (;;) {
            await new Promise(requestAnimationFrame)
            const seen = [...photo.querySelectorAll('[data-stage] img')].filter((i) => ((r) => r.bottom > 0 && r.top < innerHeight)(i.getBoundingClientRect()))
            if (seen.length && seen.every((i) => i.complete && i.naturalWidth)) {
              await Promise.all(seen.map((i) => i.decode()))
              // In the frame after this one they are on the screen.
              await new Promise(requestAnimationFrame)
              await new Promise(requestAnimationFrame)
              return { ms: Math.round(performance.now() - from), seen: seen.length, top: Math.round(photo.getBoundingClientRect().top) }
            }
            if (performance.now() - from > 15_000) return { ms: 15_000, seen: 0 }
          }
        })
        took.push(at)
        await context.close()
      }
      console.log(`        ${name}: ${took.map((t) => `${t.ms} ms for ${t.seen}`).join(', ')}; the photo's top at ${took[0].top}`)
      assert(took.every((t) => t.ms <= 3000))
    }
  },
}
for (const count of [120, 300])
  scenarios[`G03 the bytes of ${count}`] = async () => {
    await mock(`reset=1&count=${count}`)
    const limit = count === 120 ? 500 * 1024 : 1024 * 1024
    // One after the other in a window; the four of them side by side.
    const jobs = Object.entries(WINDOWS).flatMap(([name, options]) => [1, 2].map((deviceScaleFactor) => [name, { ...options, deviceScaleFactor }]))
    await Promise.all(
      jobs.map(async ([name, options]) => {
        const all = []
        for (let i = 0; i < 3; i++) {
          const v = await visit(options)
          const already = v.requests().length
          await past(v.page)
          await v.page.waitForTimeout(5000)
          const since = v.requests().slice(already)
          assert.equal(since.filter((r) => r.url.endsWith('.webp') && r.url.includes('/v1/school/crowd/') && r.done).length, count)
          all.push(since.reduce((sum, r) => sum + r.bytes, 0))
          if (i === 0 && name === 'computer' && options.deviceScaleFactor === 1) console.log(`        beside the pictures: ${since.filter((r) => !r.url.endsWith('.webp')).map((r) => `${new URL(r.url).pathname} ${kb(r.bytes)}`).join(', ')}`)
          await v.context.close()
        }
        console.log(`        ${name}, ${options.deviceScaleFactor}×: ${all.map(kb).join(', ')} KB`)
        assert(all.every((bytes) => bytes <= limit))
      }),
    )
  }
scenarios['G05 nothing on the page moves'] = async () => {
  await mock('reset=1&count=120')
  await Promise.all(
    Object.entries(WINDOWS).flatMap(([name, options]) =>
      ['open', 'closed'].map(async (notice) => {
        const all = []
        for (let i = 0; i < 3; i++) {
          const context = await browser.newContext(options)
          const page = await context.newPage()
          await page.addInitScript((closed) => {
            // Inside the notice's dates, whatever today is.
            Date.now = () => Date.parse('2026-12-25T12:00:00+08:00') + performance.now()
            if (closed) localStorage.setItem('sfb:rename:2026-12-21', '1')
            window.shifts = []
            new PerformanceObserver((l) => l.getEntries().forEach((e) => e.hadRecentInput || window.shifts.push([e.value, e.sources[0]?.node?.className || e.sources[0]?.node?.nodeName, scrollY]))).observe({ type: 'layout-shift', buffered: true })
          }, notice === 'closed')
          await page.goto(`${HERE}/`, { waitUntil: 'load' })
          await page.waitForTimeout(1500)
          assert.equal(await page.locator('[data-rename]').isVisible(), notice === 'open')
          await past(page)
          await page.waitForTimeout(1500)
          assert.equal(await page.locator('[data-stage] img').count(), 120)
          const shifts = await page.evaluate(() => window.shifts)
          all.push(shifts.reduce((sum, [value]) => sum + value, 0))
          const most = shifts.toSorted(([a], [b]) => b - a)[0]
          if (most?.[0] > 0.02) console.log(`        ${name}: ${most[0].toFixed(4)} by ${most[1]}, scrolled to ${most[2]}`)
          await context.close()
        }
        console.log(`        ${name}, the rename notice ${notice}: ${all.map((s) => s.toFixed(4)).join(', ')}`)
        assert(all.every((s) => s <= 0.1))
      }),
    ),
  )
}

console.log(`chrome ${browser.version()}`)
let failed = 0
const names = Object.keys(scenarios).filter((n) => n.includes(only))
for (const name of names) {
  try {
    await scenarios[name]()
    console.log(`ok      ${name}`)
  } catch (error) {
    failed++
    console.log(`FAILED  ${name}: ${error.message}`)
  }
}
await browser.close()
for (const s of servers) s.close()
school.kill()
process.exitCode = failed || !names.length ? 1 : 0
