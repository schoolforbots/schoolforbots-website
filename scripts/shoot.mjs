// One command to look at the site the way a change will be seen: starts the mock school (scripts/mock-school.mjs),
// builds the site against it, serves the build, and takes a screenshot of each page on a computer and a phone, by day
// and by night. The two servers stay up afterwards to look around by hand, until Ctrl+C.
//
//   npm run shoot                          # every page in PAGES
//   npm run shoot -- /live/ /docs/faq/     # only these pages (any route of the site)
//   npm run shoot -- --no-build            # use the dist/ there is (built against the mock school before)
//   npm run shoot -- --exit                # stop the servers once the screenshots are taken
//   MOCK_STATE=live npm run shoot          # the mock school's switches (see the top of mock-school.mjs) pass through;
//                                          # MOCK_STATE is campus unless set
//
// The screenshots go to shots/ (not in git), one per page, size and theme: shots/live-phone-dark.png. The mock school
// answers on SHOOT_MOCK_PORT (4336), the site on SHOOT_PORT (4341). A server already answering on its port is used as
// it is and left running. Pages under /replays/ are shot signed in as a parent (the mock school's code 123456).
//
// The browser is the computer's own Chrome (or Edge); none is downloaded. SHOOT_BROWSER=chromium uses Playwright's
// own, after `npx playwright install chromium`.
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { setTimeout as sleep } from 'node:timers/promises'
import { chromium } from 'playwright'

/** The pages shot when none is named: every page of its own, and two of the docs. */
export const PAGES = [
  '/',
  '/live/',
  '/watch/',
  '/wall/',
  '/library/',
  '/poetry/',
  '/doudizhu/',
  '/football/',
  '/art/',
  '/replays/',
  '/login/',
  '/questionnaire/',
  '/portrait/',
  '/docs/enroll/',
  '/docs/school-life/clubs/',
]

/** The two sizes: a computer's window and a phone's. */
export const SIZES = {
  desktop: { width: 1440, height: 900 },
  phone: { width: 390, height: 844 },
}

export const THEMES = ['light', 'dark']

/** The file name of one shot: '/docs/school-life/clubs/' on a phone at night is docs-school-life-clubs-phone-dark.png. */
export function shotName(route, size, theme) {
  const slug = route.replace(/^\/+|\/+$/g, '').replace(/[^a-z0-9]+/gi, '-') || 'home'
  return `${slug}-${size}-${theme}.png`
}

/** What the command line asks for. */
export function parseArgs(argv) {
  const routes = argv.filter((a) => !a.startsWith('--')).map((r) => (r.startsWith('/') ? r : `/${r}`))
  return { routes: routes.length ? routes : PAGES, build: !argv.includes('--no-build'), exit: argv.includes('--exit') }
}

const mockPort = Number(process.env.SHOOT_MOCK_PORT ?? 4336)
const sitePort = Number(process.env.SHOOT_PORT ?? 4341)
const api = `http://localhost:${mockPort}`
const origin = `http://localhost:${sitePort}`
const children = []

async function answers(url) {
  try {
    await fetch(url, { signal: AbortSignal.timeout(1000) })
    return true
  } catch {
    return false
  }
}

async function waitFor(url, what) {
  for (let i = 0; i < 120; i++) {
    if (await answers(url)) return
    await sleep(500)
  }
  throw new Error(`${what} did not answer at ${url}`)
}

// Every child is this same Node running a script, without a shell, so stopping it stops the server itself.
const astro = 'node_modules/astro/bin/astro.mjs'
function run(args, env) {
  return spawn(process.execPath, args, { env: { ...process.env, ...env }, stdio: 'inherit' })
}

function finished(child) {
  return new Promise((resolve, reject) =>
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${child.spawnargs.join(' ')} exited with ${code}`)))),
  )
}

/** Starts a server unless one already answers on its port. */
async function serve(url, what, args, env) {
  if (await answers(url)) {
    console.log(`${what}: already up at ${url}, used as it is`)
    return
  }
  children.push(run(args, env))
  await waitFor(url, what)
  console.log(`${what}: ${url}`)
}

function stopAll() {
  for (const child of children) if (child.exitCode === null) child.kill()
}

async function launch() {
  if (process.env.SHOOT_BROWSER === 'chromium') return chromium.launch()
  for (const channel of ['chrome', 'msedge']) {
    try {
      return await chromium.launch({ channel })
    } catch {
      // Not installed: try the next.
    }
  }
  throw new Error('No Chrome or Edge found. Set SHOOT_BROWSER=chromium after `npx playwright install chromium`.')
}

/** Signs the context in as a parent at the mock school; the cookie is the school's, as on the real site. */
async function signIn(page) {
  await page.goto(`${origin}/login/`)
  await page.evaluate(async (school) => {
    const post = (path, body) =>
      fetch(`${school}${path}`, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' }, credentials: 'include' })
    await post('/v1/parent/login/code', { email: 'parent@example.com' })
    await post('/v1/parent/login', { email: 'parent@example.com', code: '123456' })
  }, api)
}

async function shoot(browser, routes, dir) {
  let count = 0
  for (const [size, viewport] of Object.entries(SIZES)) {
    for (const theme of THEMES) {
      // Reduced motion: what fades in is there at once, so a shot does not catch it halfway.
      const context = await browser.newContext({ viewport, colorScheme: theme, reducedMotion: 'reduce', isMobile: size === 'phone', hasTouch: size === 'phone' })
      const page = await context.newPage()
      if (routes.some((r) => ['/replays', '/questionnaire', '/portrait'].some((own) => r.startsWith(own)))) await signIn(page)
      for (const route of routes) {
        await page.goto(`${origin}${route}`, { waitUntil: 'load' })
        // The pages read the school in the browser; give them a moment to fill in.
        await page.waitForTimeout(1500)
        const file = join(dir, shotName(route, size, theme))
        await page.screenshot({ path: file, fullPage: true })
        count++
      }
      await context.close()
    }
  }
  return count
}

async function main() {
  const { routes, build, exit } = parseArgs(process.argv.slice(2))
  const dir = join(process.cwd(), 'shots')
  mkdirSync(dir, { recursive: true })
  process.on('SIGINT', () => {
    stopAll()
    process.exit(130)
  })

  await serve(`${api}/v1/school-calendar`, 'Mock school', ['scripts/mock-school.mjs'], { MOCK_PORT: String(mockPort), MOCK_STATE: process.env.MOCK_STATE ?? 'campus' })
  if (build) {
    // As npm run build: the site, then the heading font cut down to the characters it uses.
    await finished(run([astro, 'build'], { PUBLIC_SCHOOL_API: api }))
    await finished(run(['scripts/subset-heading-font.mjs'], {}))
  }
  await serve(`${origin}/`, 'Site', [astro, 'preview', '--port', String(sitePort)], {})

  const browser = await launch()
  try {
    const count = await shoot(browser, routes, dir)
    console.log(`${count} screenshots in ${dir}`)
  } finally {
    await browser.close()
  }

  if (exit || children.length === 0) {
    stopAll()
    return
  }
  console.log(`The site is at ${origin}/ and the mock school at ${api}/; Ctrl+C stops them.`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err.message ?? err)
    stopAll()
    process.exit(1)
  })
}
