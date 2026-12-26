// What the tests in the computer's own Chrome (or Edge) share: the built site, mock schools, and browsers that can reach
// this computer and nothing else. Build first, for the school where a browser will look for it:
//   PUBLIC_SCHOOL_API=http://localhost:4352 npm run build
// On the command line, words are for a scenario's name, --edge for Edge.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

export const root = fileURLToPath(new URL('../../', import.meta.url))
const args = process.argv.slice(2)
export const channel = args.includes('--edge') ? 'msedge' : 'chrome'
const only = args.find((a) => !a.startsWith('--')) ?? ''

/** Where the build looks for the school; each browser finds its own school there. */
export const BUILT_FOR = 4352

/** A mock school on a port the computer picks, so that it is never somebody else's. It passes nothing on to a real one. */
async function startSchool() {
  const plain = Object.fromEntries(['QUESTIONNAIRE', 'QUESTIONNAIRE_FAULT', 'PORTRAITS', 'PORTRAITS_FAULT', 'CROWD', 'CROWD_FAULT', 'MAINTENANCE', 'CHILDREN'].map((name) => [`MOCK_${name}`, '']))
  const child = spawn(process.execPath, [join(root, 'scripts/mock-school.mjs')], {
    env: { ...process.env, ...plain, MOCK_PORT: '0', MOCK_HOST: '127.0.0.1', MOCK_UPSTREAM: 'http://127.0.0.1:9' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  process.once('exit', () => child.kill())
  const said = await new Promise((up, down) => {
    child.stdout.once('data', (words) => up(String(words)))
    child.once('exit', () => down(new Error('the mock school did not start')))
  })
  const host = `127.0.0.1:${said.match(/localhost:(\d+)/)[1]}`
  return { host, get: async (path) => (await fetch(`http://${host}${path}`)).json(), stop: () => child.kill() }
}

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' }
const site = createServer(async (req, res) => {
  const path = normalize(new URL(req.url, 'http://localhost').pathname)
  const body = await readFile(join(root, 'dist', /[\\/]$/.test(path) ? `${path}index.html` : path)).catch(() => null)
  res.writeHead(body ? 200 : 404, { 'Content-Type': types[extname(path)] ?? (/[\\/]$/.test(path) ? types['.html'] : 'application/octet-stream') })
  res.end(body ?? '')
})
await new Promise((up) => site.listen(0, 'localhost', up))
export const ORIGIN = `http://localhost:${site.address().port}`
const closeSite = () => {
  site.closeAllConnections()
  site.close()
}

/** A browser that finds the school at `host`, this site, and nothing else. Playwright hides the scrollbars unless told not to. */
const launch = (host, scrollbars = false) =>
  chromium.launch({
    channel,
    // Playwright turns off the cache behind Back and Forward; here it is the point.
    ignoreDefaultArgs: ['--disable-back-forward-cache', ...(scrollbars ? ['--hide-scrollbars'] : [])],
    args: [`--host-resolver-rules=MAP localhost:${BUILT_FOR} ${host}, MAP ${new URL(ORIGIN).host} ${new URL(ORIGIN).host}, MAP * ~NOTFOUND`],
  })

/** Milliseconds `work` takes. */
export async function timed(work) {
  const from = Date.now()
  await work()
  return Date.now() - from
}

/** Until `is` says so; for what only the mock school knows. */
export async function until(is, otherwise) {
  for (let i = 0; i < 200; i++) {
    if (await is()) return
    await new Promise((r) => setTimeout(r, 25))
  }
  assert.fail(otherwise)
}

/** One visitor's tab, in a context of its own or one shared with another tab, and what any page's tests do in it. */
export async function visitor(browser, { context: shared, options = {} } = {}) {
  const context = shared ?? (await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', ...options }))
  const page = await context.newPage()
  const hosts = new Set()
  const problems = []
  context.on('request', (r) => {
    const { protocol, host } = new URL(r.url())
    if (protocol.startsWith('http')) hosts.add(host)
  })
  page.on('pageerror', (e) => problems.push(String(e)))
  await page.addInitScript(() => addEventListener('pageshow', (e) => (window.kept = e.persisted)))
  const v = {
    page, context, hosts, problems,
    open: async (path) => void (await page.goto(ORIGIN + path)),
    /** The email, the code, and back to where the sign-in page was asked for. */
    async signIn(email, from) {
      if (!page.url().includes('/login/')) await v.open(`/login/?next=${encodeURIComponent(from)}`)
      await page.locator('#login-email').fill(email)
      await page.locator('[data-email-form] button').click()
      await page.locator('#login-code').fill('123456')
      await page.locator('[data-code-form] button').click()
      // With nowhere to go back to, the sign-in page stays and says so.
      if (from === '' || from === '/') await page.locator('[data-step="done"]').waitFor()
      if (from === '/') await v.open('/')
      else if (from) await page.waitForURL(ORIGIN + from)
    },
    /** Out by the card in the top bar. */
    async signOut() {
      await page.locator('.wide-account summary').click()
      await page.locator('.wide-account [data-sign-out]').click()
    },
    async signedOut() {
      await page.locator('.wide-account [data-account-out]').waitFor()
    },
    /** Stops the requests to `url` on their way: `asked` once there is one, `go` to let them on. */
    async stop(url) {
      const asked = Promise.withResolvers()
      const on = Promise.withResolvers()
      await page.route(url, async (route) => {
        asked.resolve()
        await on.promise
        await route.continue()
      })
      return { asked: asked.promise, go: on.resolve }
    },
    /** Back or forward; a page the browser kept does not load again, so only its coming is waited for. */
    back: () => page.goBack({ waitUntil: 'commit' }),
    forward: () => page.goForward({ waitUntil: 'commit' }),
    async kept(expected = true) {
      assert.equal(await page.evaluate(() => window.kept), expected, 'whether the browser had kept the page as it was')
    },
  }
  return v
}

/** What is too wide, cut off, or too close together inside `root`. */
export const wrongLayout = (page, root) =>
  page.evaluate((root) => {
    const out = []
    if (document.documentElement.scrollWidth > innerWidth) out.push('the page scrolls sideways')
    const parts = [...document.querySelectorAll(`${root} :is(label, legend, h2, li, p, button, .ui-btn, .ui-badge, textarea, input, canvas, figcaption)`)].filter((e) => e.getClientRects().length)
    for (const e of parts) {
      const r = e.getBoundingClientRect()
      if (r.left < 0 || r.right > innerWidth + 0.5) out.push(`outside: ${e.outerHTML.slice(0, 80)}`)
      if (e.tagName !== 'TEXTAREA' && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') out.push(`cut: ${e.outerHTML.slice(0, 80)}`)
    }
    const overlap = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1
    for (const kind of ['.ui-choices__option', '.ui-btn']) {
      const rows = [...document.querySelectorAll(`${root} ${kind}`)].filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect())
      rows.forEach((a, i) => {
        if (kind === '.ui-choices__option' && a.height < 43.5) out.push('an option too low to touch')
        for (const b of rows.slice(i + 1)) if (overlap(a, b)) out.push(`${kind} overlap`)
      })
    }
    return out
  }, root)

/** The words inside `root` under 4.5:1 on what is behind them, and a text box's edge under 3:1. */
export const lowContrast = (page, root) =>
  page.evaluate((root) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })
    const rgb = (...layers) => {
      canvas.clearRect(0, 0, 1, 1)
      for (const c of layers) {
        canvas.fillStyle = c
        canvas.fillRect(0, 0, 1, 1)
      }
      return [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3)
    }
    const light = (c) => c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0)
    const ratio = (a, b) => {
      const [x, y] = [light(a), light(b)].sort((m, n) => n - m)
      return (x + 0.05) / (y + 0.05)
    }
    const grounds = (e) => {
      const out = []
      for (let n = e; n; n = n.parentElement) out.unshift(getComputedStyle(n).backgroundColor)
      return out
    }
    const out = []
    const walker = document.createTreeWalker(document.querySelector(root), NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const e = walker.currentNode.parentElement
      if (!walker.currentNode.data.trim() || !e.getClientRects().length) continue
      const under = grounds(e)
      const r = ratio(rgb(...under, getComputedStyle(e).color), rgb(...under))
      if (r < 4.5) out.push(`${r.toFixed(2)} ${walker.currentNode.data.trim().slice(0, 20)}`)
    }
    for (const box of document.querySelectorAll(`${root} textarea`)) {
      for (const under of [grounds(box), grounds(box.parentElement)]) {
        const r = ratio(rgb(getComputedStyle(box).borderTopColor), rgb(...under))
        if (r < 3) out.push(`${r.toFixed(2)} the box's edge`)
      }
    }
    return out
  }, root)

/**
 * Runs the scenarios with the word given in their name, `lots` at a time, each lot with a browser and a school of its
 * own, since a fault set at a school is for everybody there. `waits`: those that wait something out, taken first.
 * One not over after `longest` milliseconds has failed. `begin` sets the school as at first and gives what a scenario is run with;
 * `withScrollbars` starts another browser, for the scenario to close, whose scrollbars take up room as on most computers.
 */
export async function runAll({ scenarios, waits, shots, file, lots, longest = 100_000 }, begin) {
  await mkdir(shots, { recursive: true })
  const names = Object.keys(scenarios).filter((n) => n.includes(only))
  const waiting = names.toSorted((a, b) => Number(waits(b)) - Number(waits(a)))
  const began = Date.now()
  let failed = 0
  async function lot(number) {
    const { host, get, stop } = await startSchool()
    const browser = await launch(host)
    if (number === 0) console.log(`${channel} ${browser.version()}`)
    while (waiting.length) {
      const name = waiting.shift()
      const t = await begin({ browser, get, withScrollbars: () => launch(host, true) }, name)
      t.page.setDefaultTimeout(8000)
      const from = Date.now()
      try {
        let late
        const tooLong = new Promise((_, no) => (late = setTimeout(() => no(new Error('still not over')), longest)))
        await Promise.race([scenarios[name](t), tooLong]).finally(() => clearTimeout(late))
        assert.deepEqual(t.problems, [])
        console.log(`ok      ${name} (${Date.now() - from} ms)`)
      } catch (error) {
        failed++
        const where = error.stack?.split('\n').filter((l) => l.includes(file)).slice(0, 3).join('\n')
        console.log(`FAILED  ${name}: ${error.message}\n${where}`)
        await t.page.screenshot({ path: `${shots}FAILED-${name.replaceAll(/\W+/g, '-')}.png`, fullPage: true }).catch(() => {})
      }
      await t.context.close()
    }
    await browser.close()
    stop()
  }
  await Promise.all(Array.from({ length: Math.min(lots, names.length) }, (_, i) => lot(i)))
  closeSite()
  console.log(`${names.length - failed} of ${names.length} passed in ${Math.round((Date.now() - began) / 1000)} s`)
  process.exitCode = failed || !names.length ? 1 : 0
}
