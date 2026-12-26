// The campus behind the homepage in the computer's own Chrome (or Edge), against the mock school: what it downloads,
// where everything lies, and that it comes and goes with the theme and the motion setting.
//   PUBLIC_SCHOOL_API=http://localhost:4352 npm run build && npm run test:home-scene
//   npm run test:home-scene -- weighs        # only the scenarios with this in their name
//   npm run test:home-scene -- --edge        # in Edge
//
// For reading it by hand, in the console of the page:
//   document.querySelector('[data-scene-view]').scene()
// gives the set of pictures (desktop or phone), how much larger they are drawn, the progress down the page (0 to 1),
// the season with how much of the next is mixed in, and where each layer's strip and the family are, in page pixels
// from the window's top left corner; null while the campus is not shown. To see the campus alone, add this style:
//   body *{visibility:hidden!important}[data-home-scene],[data-home-scene] *{visibility:visible!important}
import assert from 'node:assert/strict'
import { join } from 'node:path'
import manifest from '../../src/data/home-scene.json' with { type: 'json' }
import { homepageFiles } from '../dist/homepage-files.ts'
import { BUILT_FOR, ORIGIN, channel, root, runAll, until, visitor } from './harness.mjs'

const shots = join(root, 'shots', 'home-scene', channel, '/')
const MOVING = { reducedMotion: 'no-preference' }
const WINDOWS = {
  computer: { viewport: { width: 1440, height: 900 } },
  tablet: { viewport: { width: 768, height: 1024 }, hasTouch: true },
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
}
const BUDGET = 300 * 1024
const campus = new Set(Object.values(manifest.sets).flatMap((set) => Object.values(set.images).map((p) => `/${p.src}`)))
const rest = new Set(homepageFiles(ORIGIN).filter((f) => !campus.has(f)))

/** What a request of the homepage is for; undefined for one nobody has thought of. */
function kindOf(address) {
  const { origin, host, pathname } = new URL(address)
  if (host === `localhost:${BUILT_FOR}` || host === 'status.schoolforbots.org') return 'the school'
  if (origin !== ORIGIN) return undefined
  if (campus.has(pathname)) return 'campus'
  if (pathname === '/' || rest.has(pathname)) return 'page'
  if (pathname.endsWith('.woff2')) return 'font'
  // The rooms and the students in them, read once the school says who is where.
  if (/^\/school-assets\/(avatars|campus|characters|rooms)\/.+\.webp$/.test(pathname)) return 'the live campus'
}

async function opened(browser, options, theme = 'light') {
  const v = await visitor(browser, { options: { ...MOVING, ...options } })
  await v.context.addInitScript((theme) => localStorage.getItem('starlight-theme') ?? localStorage.setItem('starlight-theme', theme), theme)
  const asked = []
  v.page.on('request', (r) => r.url().startsWith('http') && asked.push(r.url()))
  const { page } = v
  const t = {
    ...v, asked,
    pictures: () => asked.map((u) => new URL(u).pathname).filter((p) => campus.has(p)),
    scene: () => page.evaluate(() => document.querySelector('[data-scene-view]').scene()),
    /** The homepage with the group photo in place, since it makes the page longer, and nothing still on its way. */
    async home() {
      await v.open('/')
      await page.locator('[data-crowd]').waitFor()
      await page.waitForLoadState('networkidle')
      await page.evaluate(() => (document.documentElement.style.scrollBehavior = 'auto'))
    },
    async to(progress) {
      await page.evaluate(async (progress) => {
        scrollTo(0, progress * (document.documentElement.scrollHeight - innerHeight))
        for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame)
      }, progress)
      return t.scene()
    },
    /** Down the whole page and back, so that everything that waits to be seen is asked for. */
    async through() {
      for (let i = 0; i <= 10; i++) await t.to(i / 10)
      await page.waitForLoadState('networkidle')
      await t.to(0)
    },
  }
  return t
}

/** Every request has a kind, and the campus weighs `bytes` as sent, headers and all. */
async function weighed(t) {
  const session = await t.context.newCDPSession(t.page)
  await session.send('Network.enable')
  const urls = new Map()
  let bytes = 0
  session.on('Network.requestWillBeSent', (e) => urls.set(e.requestId, e.request.url))
  session.on('Network.loadingFinished', (e) => {
    if (kindOf(urls.get(e.requestId) ?? ORIGIN) === 'campus') bytes += e.encodedDataLength
  })
  return () => {
    assert.deepEqual([...urls.values()].filter((u) => u.startsWith('http') && !kindOf(u)), [], 'requests of no known kind')
    assert.ok(bytes <= BUDGET, `the campus weighs ${bytes} bytes`)
    console.log(`        campus ${(bytes / 1024).toFixed(1)} KB: ${t.pictures().map((p) => p.match(/([^/]+)\.[0-9a-f]{8}/)[1]).sort().join(' ')}`)
    return bytes
  }
}
const srcs = (set, names) => names.map((n) => `/${set.images[n].src}`).sort()
const SEASONS = ['spring', 'summer', 'autumn', 'winter']
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} and ${b}`)
/** The same campus in the same places, within 2 pixels. */
function same(a, b) {
  near(a.progress, b.progress, 0.0005, 'progress')
  assert.equal(a.season, b.season)
  for (const layer of Object.keys(a.layers)) for (const k of ['x', 'y']) near(a.layers[layer][k], b.layers[layer][k], 2, `${layer} ${k}`)
  for (const k of ['x', 'y', 'width', 'height']) near(a.hero[k], b.hero[k], 1, `the family's ${k}`)
}

const { desktop, tablet, phone } = manifest.sets
const scenarios = {}
for (const [name, options] of Object.entries(WINDOWS)) {
  scenarios[`weighs, ${name}, by day`] = async ({ browser }) => {
    const t = await opened(browser, options)
    const weigh = await weighed(t)
    await t.home()
    await t.through()
    assert.ok(weigh() > 100_000)
    const set = name === 'phone' ? phone : desktop
    const family = name === 'computer' ? desktop : tablet
    assert.deepEqual(t.pictures().sort(), [...srcs(set, SEASONS), ...srcs(family, ['hero'])].sort())
    assert.deepEqual(t.problems, [])
    await t.page.screenshot({ path: `${shots}${name}.png` })
    await t.context.close()
  }
  for (const [when, more, theme] of [['at night', {}, 'dark'], ['with reduced motion', { reducedMotion: 'reduce' }, 'light']]) {
    scenarios[`weighs, ${name}, ${when}: nothing yet`] = async ({ browser }) => {
      const t = await opened(browser, { ...options, ...more }, theme)
      const weigh = await weighed(t)
      await t.home()
      await t.through()
      assert.equal(weigh(), 0)
      assert.equal(await t.scene(), null)
      assert.equal(await t.page.locator('[data-home-scene]').isVisible(), false)
      await t.context.close()
    }
  }
  scenarios[`weighs, ${name}, without script`] = async ({ browser }) => {
    const t = await opened(browser, { ...options, javaScriptEnabled: false })
    const weigh = await weighed(t)
    await t.open('/')
    await t.page.waitForLoadState('networkidle')
    assert.ok(weigh() > 40_000)
    assert.deepEqual(t.pictures().sort(), srcs({ computer: desktop, tablet, phone }[name], ['heroNight', 'static']))
    await t.context.close()
  }
}

scenarios['without script everything lies where it does with it'] = async ({ browser }) => {
  const sizes = [[1440, 900], [1441, 900], [1920, 1080], [1921, 1080], [2560, 1440], [3440, 1440], [1080, 1920], [1024, 768], [1023, 768], [970, 400], [844, 390], [800, 1700], [768, 1024], [767, 1024], [600, 900], [599, 900], [390, 844], [320, 640]]
  const [plain, scripted] = await Promise.all([opened(browser, { javaScriptEnabled: false }), opened(browser, {})])
  await Promise.all([plain.open('/'), scripted.home()])
  for (const [width, height] of sizes) {
    await Promise.all([plain, scripted].map((t) => t.page.setViewportSize({ width, height })))
    const at = `${width}x${height}`
    // The right pictures for the size are there once nothing is being fetched.
    await scripted.page.waitForFunction((phone) => document.querySelector('[data-scene-view]').scene().set === (phone ? 'phone' : 'desktop'), width < 600)
    await Promise.all([plain, scripted].map((t) => t.page.waitForLoadState('networkidle')))
    await plain.page.waitForFunction(() => [...document.querySelectorAll('.home-scene img')].every((i) => i.complete))
    await scripted.page.waitForFunction((small) => document.querySelector('[data-scene-hero]').width === (small ? 66 : 98), width < 1024)
    const scene = await scripted.to(0)
    const [still, family] = await plain.page.locator('.home-scene img').all()
    const [box, hero] = [await still.boundingBox(), await family.boundingBox()]
    const isTablet = (await still.evaluate((i) => i.currentSrc)).includes('tablet')
    assert.equal(isTablet, scene.set === 'desktop' && width < 1024 && scene.scale === 2, at)
    near(box.x, scene.layers.mtn.x + (isTablet ? tablet.left.sky * scene.scale : 0), 0.1, `${at}, the picture`)
    near(box.y + box.height, height, 0.1, `${at}, the picture's lower edge`)
    near(box.width, (scene.set === 'phone' ? 390 : isTablet ? 512 : 960) * scene.scale, 0.1, `${at}, the picture's width`)
    for (const k of ['x', 'y', 'width', 'height']) near(hero[k], scene.hero[k], 0.1, `${at}, the family's ${k}`)
  }
  await Promise.all([plain, scripted].map((t) => t.context.close()))
}

scenarios['the same place on the page always looks the same'] = async ({ browser }) => {
  for (const options of [WINDOWS.computer, WINDOWS.phone]) {
    const t = await opened(browser, options)
    await t.home()
    const first = await t.to(0.5)
    const end = await t.to(1)
    assert.equal(end.season, 'winter')
    near(end.progress, 1, 0.0005, 'the end of the page')
    same(await t.to(0.5), first)
    await t.page.goto(`${ORIGIN}/docs/faq/`)
    await t.back()
    await t.page.locator('[data-crowd]').waitFor()
    same(await t.to(0.5), first)
    // The page gets shorter: the end is still the end.
    await t.page.evaluate(() => document.querySelector('[data-crowd]').remove())
    same(await t.to(1), end)
    await t.context.close()
  }
}

scenarios['a turned phone gets the other pictures'] = async ({ browser }) => {
  const [t, straight] = [await opened(browser, WINDOWS.phone), await opened(browser, { ...WINDOWS.phone, viewport: { width: 844, height: 390 } })]
  await Promise.all([t.home(), straight.home()])
  const before = await t.to(0)
  await t.page.setViewportSize({ width: 844, height: 390 })
  await t.page.waitForFunction(() => document.querySelector('[data-scene-view]').scene().set === 'desktop')
  same(await t.to(0.5), await straight.to(0.5))
  await t.page.setViewportSize({ width: 390, height: 844 })
  await t.page.waitForFunction(() => document.querySelector('[data-scene-view]').scene().set === 'phone')
  same(await t.to(0), before)
  assert.deepEqual(t.problems, [])
  await Promise.all([t, straight].map((v) => v.context.close()))
}

scenarios['comes and goes with the theme and the motion setting'] = async ({ browser }) => {
  const t = await opened(browser, WINDOWS.computer, 'dark')
  await t.home()
  assert.deepEqual(t.pictures(), [])
  const shown = async (yes) => {
    await t.page.waitForFunction((yes) => Boolean(document.querySelector('[data-scene-view]').scene()?.hero) === yes, yes)
    assert.equal(await t.page.locator('[data-home-scene]').isVisible(), yes)
    const wash = await t.page.evaluate(() => getComputedStyle(document.querySelector('.hero'), '::before').display)
    assert.equal(wash === 'none', yes, 'the plain ground is there when the campus is not')
  }
  const toggle = () => t.page.locator('sfb-theme-toggle button:visible').first().click()
  await shown(false)
  await toggle()
  await shown(true)
  await until(() => t.pictures().length === 5, 'not every picture was asked for')
  const half = await t.to(0.5)
  await toggle()
  await shown(false)
  await toggle()
  await shown(true)
  same(await t.scene(), half)
  /** Sets it, and waits for the page to have been told, which comes a little after a media query says so. */
  const motion = async (reducedMotion) => {
    await t.page.evaluate(() => void (window.told = new Promise((r) => matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', r, { once: true }))))
    await t.page.emulateMedia({ reducedMotion })
    await t.page.evaluate(() => window.told.then(() => {}))
  }
  await motion('reduce')
  await shown(false)
  await t.to(0.9)
  await motion('no-preference')
  await shown(true)
  near((await t.scene()).progress, 0.9, 0.001, 'where the reader is by then')
  assert.equal(t.pictures().length, 5, 'nothing is downloaded twice')
  assert.deepEqual(t.problems, [])
  await t.context.close()
}

scenarios['without its pictures the page is whole'] = async ({ browser }) => {
  const t = await opened(browser, WINDOWS.computer)
  await t.page.route('**/home-scene/*', (r) => r.abort())
  await t.home()
  await t.through()
  assert.equal((await t.scene()).hero, null)
  assert.deepEqual(t.problems, [])
  await t.context.close()
}

await runAll({ scenarios, waits: (name) => /lies|same place/.test(name), shots, file: 'home-scene.mjs', lots: 3 }, async ({ browser, get }) => {
  await get('/mock/crowd?reset=1')
  return { ...(await visitor(browser)), browser }
})
