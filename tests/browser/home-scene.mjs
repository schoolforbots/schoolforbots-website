// The campus behind the homepage in the computer's own Chrome (or Edge), against the mock school: what it downloads,
// where everything lies, that day turns to night and back, that it stands still with reduced motion, what is left when
// pictures do not come, and that the page in front of it can be read.
//   PUBLIC_SCHOOL_API=http://localhost:4352 npm run build && npm run test:home-scene
//   npm run test:home-scene -- weighs        # only the scenarios with this in their name
//   npm run test:home-scene -- --edge        # in Edge
//
// For reading it by hand, in the console of the page:
//   document.querySelector('[data-scene-view]').scene()
// gives the set of pictures (desktop or phone), how much larger they are drawn, whether it is day or night, whether the
// lights are on, the progress down the page (0 to 1),
// the season with how much of the next is mixed in, and where each layer's strip and the family are, in page pixels
// from the window's top left corner; null until the campus is first drawn. To see the campus alone, add this style:
//   body *{visibility:hidden!important}[data-home-scene],[data-home-scene] *{visibility:visible!important}
import assert from 'node:assert/strict'
import { join } from 'node:path'
import manifest from '../../src/data/home-scene.json' with { type: 'json' }
import sharp from 'sharp'
import { WASH } from '../../src/lib/home-scene/wash.ts'
import { homepageFiles } from '../dist/homepage-files.ts'
import { wordsOf } from './contrast.mjs'
import approved from './approved-colours.json' with { type: 'json' }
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
  const set = name === 'phone' ? phone : desktop
  const family = name === 'computer' ? desktop : tablet
  for (const [when, theme, sheets] of [['by day', 'light', SEASONS], ['at night', 'dark', [...SEASONS, 'lights']]]) {
    scenarios[`weighs, ${name}, ${when}`] = async ({ browser }) => {
      const t = await opened(browser, options, theme)
      const weigh = await weighed(t)
      await t.home()
      await t.through()
      assert.ok(weigh() > 100_000)
      assert.deepEqual(t.pictures().sort(), [...srcs(set, sheets), ...srcs(family, ['hero'])].sort())
      const scene = await t.scene()
      assert.deepEqual([scene.theme, scene.lit], theme === 'dark' ? ['night', true] : ['day', false])
      assert.deepEqual(t.problems, [])
      await t.page.screenshot({ path: `${shots}${name}-${theme}.png` })
      await t.context.close()
    }
  }
  for (const theme of ['light', 'dark']) {
    scenarios[`weighs, ${name}, ${theme}, with reduced motion: spring only`] = async ({ browser }) => {
      const t = await opened(browser, { ...options, reducedMotion: 'reduce' }, theme)
      const weigh = await weighed(t)
      await t.home()
      await t.through()
      assert.ok(weigh() > 30_000)
      assert.deepEqual(t.pictures().sort(), [...srcs(set, theme === 'dark' ? ['spring', 'lights'] : ['spring']), ...srcs(family, ['hero'])].sort())
      const top = await t.to(0)
      assert.deepEqual([top.progress, top.season, top.next, top.lit], [0, 'spring', 0, theme === 'dark'])
      const picture = await painted(t)
      for (const at of [0.3, 1]) {
        assert.deepEqual(await t.to(at), top)
        assert.equal(await painted(t), picture)
      }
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

/** The switch between day and night, which on a phone is in the menu. */
async function press(t) {
  const [button, menu] = [t.page.locator('sfb-theme-toggle button:visible').first(), t.page.locator('.menu-button')]
  const inMenu = await menu.isVisible()
  if (inMenu) await menu.click()
  await button.click()
  if (inMenu) await menu.click()
}
const isIn = (t, theme, lit) => t.page.waitForFunction(([theme, lit]) => {
  const s = document.querySelector('[data-scene-view]').scene()
  return s?.theme === theme && s.lit === lit
}, [theme, lit])
/** The whole of the campus as it is now, to tell whether two are the same. */
const painted = (t) => t.page.evaluate(() => ['[data-scene-view]', '[data-scene-hero]'].map((s) => document.querySelector(s).toDataURL()).join())
/** What is on the canvas, `rows` of it from the bottom: how light it is on average, and the share of dots that stand out from the one before, which in a sky alone none do. */
const seen = (t, rows = 1) =>
  t.page.evaluate((rows) => {
    const canvas = document.querySelector('[data-scene-view]')
    const copy = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height }).getContext('2d')
    copy.drawImage(canvas, 0, 0)
    const from = Math.floor(canvas.height * (1 - rows))
    const { data } = copy.getImageData(0, from, canvas.width, canvas.height - from)
    let [sum, edges] = [0, 0]
    for (let i = 0; i < data.length; i += 4) {
      sum += data[i] + data[i + 1] + data[i + 2]
      if (i && Math.abs(data[i] - data[i - 4]) + Math.abs(data[i + 1] - data[i - 3]) + Math.abs(data[i + 2] - data[i - 2]) > 24) edges++
    }
    return { light: sum / data.length / 0.75, edges: (edges * 4) / data.length }
  }, rows)

for (const name of ['computer', 'phone']) {
  scenarios[`day turns to night and back, ${name}`] = async ({ browser }) => {
    const t = await opened(browser, WINDOWS[name])
    const set = name === 'phone' ? phone : desktop
    await t.home()
    const lights = `/${set.images.lights.src}`
    await until(() => t.pictures().length === 5, 'not every picture was asked for')
    assert.ok(!t.pictures().includes(lights), 'the lights by day')
    const { asked, go } = await t.stop(`**${lights}`)
    const day = await t.to(0.4)
    const byDay = await seen(t)
    await press(t)
    await asked
    await isIn(t, 'night', false)
    same(await t.scene(), day)
    const unlit = await seen(t)
    assert.ok(unlit.light < byDay.light / 2, `as dark as night: ${unlit.light} after ${byDay.light}`)
    go()
    await isIn(t, 'night', true)
    same(await t.scene(), day)
    assert.ok((await seen(t)).light > unlit.light, 'the lights are on')
    await press(t)
    await isIn(t, 'day', false)
    assert.deepEqual(await seen(t), byDay, 'the same day as before')
    await press(t)
    await isIn(t, 'night', true)
    assert.equal(t.pictures().length, 6, 'nothing is downloaded twice')
    await t.page.reload()
    await isIn(t, 'night', true)
    assert.deepEqual(t.problems, [])
    await t.context.close()
  }
}

scenarios['the campus changes together with the theme, not a frame later'] = async ({ browser }) => {
  const t = await opened(browser, WINDOWS.computer)
  await t.home()
  const themes = await t.page.evaluate(async () => {
    const out = []
    for (const theme of ['dark', 'light']) {
      document.documentElement.dataset.theme = theme
      await Promise.resolve()
      out.push(document.querySelector('[data-scene-view]').scene().theme)
    }
    return out
  })
  assert.deepEqual(themes, ['night', 'day'])
  await t.context.close()
}

scenarios['stands still, and moves again, with the motion setting'] = async ({ browser }) => {
  const t = await opened(browser, { ...WINDOWS.computer, reducedMotion: 'reduce' }, 'dark')
  await t.home()
  /** Sets it, and waits for the page to have been told, which comes a little after a media query says so. */
  const motion = async (reducedMotion) => {
    await t.page.evaluate(() => void (window.told = new Promise((r) => matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', r, { once: true }))))
    await t.page.emulateMedia({ reducedMotion })
    await t.page.evaluate(() => window.told.then(() => {}))
  }
  const progress = (at) => t.page.waitForFunction((at) => Math.abs(document.querySelector('[data-scene-view]').scene().progress - at) < 0.001, at, { timeout: 1000 })
  await isIn(t, 'night', true)
  assert.equal((await t.to(0.6)).progress, 0)
  assert.equal(t.pictures().length, 3)
  const y = await t.page.evaluate(() => scrollY)
  await motion('no-preference')
  await progress(0.6)
  assert.equal(await t.page.evaluate(() => scrollY), y)
  await until(() => t.pictures().length === 6, 'not every picture was asked for')
  await motion('reduce')
  await progress(0)
  assert.equal(await t.page.evaluate(() => scrollY), y)
  await press(t)
  await isIn(t, 'day', false)
  assert.equal((await t.to(0.9)).progress, 0)
  await motion('no-preference')
  await progress(0.9)
  assert.equal(t.pictures().length, 6, 'nothing is downloaded twice')
  assert.deepEqual(t.problems, [])
  await t.context.close()
}

const MIDDLES = { spring: 0.1, summer: 0.375, autumn: 0.625, winter: 0.9 }
for (const [name, theme] of [['computer', 'light'], ['computer', 'dark'], ['phone', 'light'], ['phone', 'dark']]) {
  scenarios[`one picture does not come, ${name}, ${theme}`] = async ({ browser }) => {
    const set = name === 'phone' ? phone : desktop
    const missing = [...SEASONS, 'hero', ...(theme === 'dark' ? ['lights'] : [])]
    for (const lost of missing) {
      const t = await opened(browser, WINDOWS[name], theme)
      await t.page.route(`**/${set.images[lost].src}`, (r) => r.abort())
      await t.home()
      for (const [season, at] of Object.entries(MIDDLES)) {
        const scene = await t.to(at)
        assert.equal(scene.season, season)
        assert.equal(scene.lit, theme === 'dark' && lost !== 'lights')
        assert.equal(scene.hero === null, lost === 'hero')
        const { edges } = await seen(t, 0.4)
        assert.ok(edges > 0.05, `without ${lost}, in ${season}: ${edges}`)
      }
      assert.equal(t.pictures().length, missing.length, 'asked for once each')
      assert.equal(await t.page.evaluate(() => [...document.images].filter((i) => i.closest('[data-home-scene]')).length), 0)
      assert.deepEqual(t.problems, [])
      await t.context.close()
    }
  }
  scenarios[`no picture comes, ${name}, ${theme}: only the sky`] = async ({ browser }) => {
    const t = await opened(browser, WINDOWS[name], theme)
    await t.page.route('**/home-scene/*', (r) => r.abort())
    await t.home()
    await t.through()
    assert.equal((await t.scene()).hero, null)
    // The lower end of spring's sky, under the veil.
    const { edges, light } = await seen(t, 0.2)
    assert.equal(edges, 0)
    assert.ok(theme === 'dark' ? light < 100 : light > 200, `${light}`)
    assert.deepEqual(t.problems, [])
    await t.context.close()
  }
}

scenarios['the lights do not come when night falls'] = async ({ browser }) => {
  for (const options of [WINDOWS.computer, WINDOWS.phone]) {
    const t = await opened(browser, options)
    await t.page.route('**/*-lights.*', (r) => r.abort())
    await t.home()
    const day = await t.to(0.5)
    await press(t)
    await isIn(t, 'night', false)
    await until(() => t.pictures().some((p) => p.includes('-lights.')), 'the lights were not asked for')
    await t.page.waitForLoadState('networkidle')
    same(await t.scene(), day)
    await press(t)
    await isIn(t, 'day', false)
    await press(t)
    await isIn(t, 'night', false)
    assert.equal(t.pictures().filter((p) => p.includes('-lights.')).length, 1, 'asked for once')
    assert.deepEqual(t.problems, [])
    await t.context.close()
  }
}

scenarios['a turned phone keeps its pictures when the others do not come'] = async ({ browser }) => {
  for (const theme of ['light', 'dark']) {
    const t = await opened(browser, WINDOWS.phone, theme)
    await t.page.route('**/desktop-*', (r) => r.abort())
    await t.home()
    await t.page.setViewportSize({ width: 844, height: 390 })
    await until(() => t.pictures().filter((p) => p.includes('/desktop-')).length === (theme === 'dark' ? 5 : 4), 'the others were not asked for')
    await t.page.waitForLoadState('networkidle')
    assert.equal((await t.to(0.5)).set, 'phone')
    const box = await t.page.locator('[data-scene-view]').boundingBox()
    assert.ok(box.x <= 0 && box.x + box.width >= 844 && box.y <= 0 && box.y + box.height >= 390)
    assert.ok((await seen(t, 0.4)).edges > 0.05)
    assert.deepEqual(t.problems, [])
    await t.context.close()
  }
}

scenarios['an open search leaves no strip without the campus'] = async ({ withScrollbars }) => {
  const browser = await withScrollbars()
  try {
    for (const viewport of [{ width: 1440, height: 900 }, { width: 1920, height: 1080 }]) {
      const t = await opened(browser, { viewport }, 'dark')
      await t.home()
      /** As painted: the campus is laid out again in the same frame, but only just before it is. */
      const edges = () =>
        t.page.evaluate(async () => {
          for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame)
          const [box, canvas] = ['[data-home-scene]', '[data-scene-view]'].map((s) => document.querySelector(s).getBoundingClientRect())
          return { box: box.right, canvas: canvas.right }
        })
      const covered = async (right) => {
        await t.page.waitForFunction((right) => document.querySelector('[data-home-scene]').getBoundingClientRect().right === right, right)
        const { box, canvas } = await edges()
        assert.ok(canvas >= box, `the campus ends at ${canvas}, the window at ${box}`)
      }
      const before = await t.to(0.5)
      const narrow = (await edges()).box
      assert.ok(narrow < viewport.width, 'there is a scrollbar')
      await covered(narrow)
      await t.page.locator('button[data-open-modal]').first().click()
      await t.page.locator('dialog[open]').waitFor()
      await covered(viewport.width)
      await t.page.keyboard.press('Escape')
      await covered(narrow)
      same(await t.to(0.5), before)
      assert.deepEqual(t.problems, [])
      await t.context.close()
    }
  } finally {
    await browser.close()
  }
}

scenarios['the family there keep to the theme while the ones for a new window do not come'] = async ({ browser }) => {
  const t = await opened(browser, { viewport: { width: 768, height: 1024 } })
  await t.page.route('**/hero-large.*', (r) => r.abort())
  await t.home()
  const family = () =>
    t.page.evaluate(() => {
      const canvas = document.querySelector('[data-scene-hero]')
      const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
      let [sum, dots] = [0, 0]
      for (let i = 0; i < data.length; i += 4) if (data[i + 3]) [sum, dots] = [sum + data[i] + data[i + 1] + data[i + 2], dots + 3]
      return { width: canvas.width, light: sum / dots }
    })
  const byDay = await family()
  await t.page.setViewportSize({ width: 1024, height: 768 })
  await until(() => t.pictures().some((p) => p.includes('hero-large')), 'the others were not asked for')
  await t.page.waitForLoadState('networkidle')
  assert.deepEqual(await family(), byDay)
  await press(t)
  await isIn(t, 'night', true)
  const byNight = await family()
  assert.equal(byNight.width, byDay.width)
  assert.ok(byNight.light < byDay.light / 2, `${byNight.light} after ${byDay.light}`)
  await t.context.close()
}

scenarios['the seasons do not wait for lights that never answer, only a turned phone does'] = async ({ browser }) => {
  const t = await opened(browser, WINDOWS.phone, 'dark')
  await t.page.route('**/*-lights.*', () => {})
  // The page is never loaded in full, either.
  await t.page.goto(ORIGIN, { waitUntil: 'commit' })
  const count = (set) => t.pictures().filter((p) => SEASONS.some((s) => p.includes(`/${set}-${s}.`))).length
  await until(() => count('phone') === 4, 'not every season was asked for')
  await isIn(t, 'night', false)
  await t.page.setViewportSize({ width: 844, height: 390 })
  await until(() => count('desktop') === 1, 'the other set was not asked for')
  await t.page.waitForTimeout(500)
  assert.equal((await t.scene()).set, 'phone')
  await t.context.close()
}

scenarios['spring at night has the colours of the picture for readers without script'] = async ({ browser }) => {
  for (const [name, options] of Object.entries(WINDOWS)) {
    const t = await opened(browser, options, 'dark')
    await t.home()
    await t.to(0)
    await isIn(t, 'night', true)
    const { images } = { computer: desktop, tablet, phone }[name]
    // The picture is without the veil, which is laid over it here as it is over the canvas.
    const { most, mean } = await t.page.evaluate(async ({ src, left, veil }) => {
      const canvas = document.querySelector('[data-scene-view]')
      const { width, height } = canvas
      const scale = canvas.getBoundingClientRect().width / width
      const picture = Object.assign(new Image(), { src })
      await picture.decode()
      const pixels = (paint) => {
        const ctx = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d')
        paint(ctx)
        return ctx.getImageData(0, 0, width, height).data
      }
      const colour = (alpha) => `rgb(${veil.night.join(' ')} / ${alpha})`
      const expected = pixels((ctx) => {
        ctx.drawImage(picture, left ?? (width - picture.width) / 2, height - picture.height)
        ctx.fillStyle = colour(veil.opacity)
        if (innerWidth >= veil.fadeFromWidth) {
          const half = veil.clearHalfWidth / scale
          const solid = veil.solidHalfWidth / veil.clearHalfWidth / 2
          ctx.fillStyle = ctx.createLinearGradient(width / 2 - half, 0, width / 2 + half, 0)
          for (const [at, alpha] of [[0, 0], [0.5 - solid, veil.opacity], [0.5 + solid, veil.opacity], [1, 0]]) ctx.fillStyle.addColorStop(at, colour(alpha))
        }
        ctx.fillRect(0, 0, width, height)
      })
      const there = pixels((ctx) => ctx.drawImage(canvas, 0, 0))
      const apart = there.map((v, i) => Math.abs(v - expected[i]))
      return { most: apart.reduce((a, b) => Math.max(a, b)), mean: apart.reduce((a, b) => a + b / apart.length, 0) }
    }, { src: `/${images.static.src}`, left: name === 'computer' ? undefined : 0, veil: manifest.veil })
    console.log(`        ${name}: at most ${most} of 255 apart, ${mean.toFixed(2)} on average`)
    // More than 3 only in the glow of the windows at the computer's right edge, the last 15 columns of the canvas.
    assert.ok(most <= 10, `${name}: ${most} apart`)
    assert.ok(mean <= 0.5, `${name}: ${mean.toFixed(2)} apart on average`)
    await t.context.close()
  }
}

/** Takes the page away from in front of the campus. */
const alone = (t) => t.page.addStyleTag({ content: 'body *{visibility:hidden!important;transition:none!important}[data-home-scene],[data-home-scene] *{visibility:visible!important}' })
/** The window's top `high` pixels as a person sees them: what is laid over the canvas is not on the canvas. */
const shown = async (t, high) => sharp(await t.page.screenshot({ clip: { x: 0, y: 0, width: t.page.viewportSize().width, height: high } })).removeAlpha().raw().toBuffer()

// Read from the approved pictures of the whole homepage, where nothing lies in front of the campus: for each window,
// theme and place on the page, in percent, the top left corners of squares of 4 by 4 pixels and their mean colours.
for (const [name, options] of Object.entries({ ...WINDOWS, 'large computer': { viewport: { width: 1920, height: 1080 } }, 'largest computer': { viewport: { width: 2560, height: 1440 } } })) {
  scenarios[`the campus has the colours of the approved pictures, ${name}`] = async ({ browser }) => {
    for (const theme of ['light', 'dark']) {
      const t = await opened(browser, options, theme)
      const { width, height } = options.viewport
      await t.home()
      if (theme === 'dark') await isIn(t, 'night', true)
      await alone(t)
      const apart = []
      for (const [at, squares] of Object.entries(approved[width][theme])) {
        await t.to(at / 100)
        const data = await shown(t, height)
        for (const [x, y, ...colour] of squares) {
          const mean = [0, 0, 0]
          for (let i = 0; i < 16; i++) for (let c = 0; c < 3; c++) mean[c] += data[((y + (i >> 2)) * width + x + (i & 3)) * 3 + c] / 16
          apart.push({ by: Math.max(...mean.map((v, c) => Math.abs(v - colour[c]))), where: `${at}%, ${x},${y}` })
        }
      }
      apart.sort((a, b) => b.by - a.by)
      const off = apart.filter(({ by }) => by > 10)
      console.log(`        ${theme}: at most ${apart[0].by.toFixed(1)} of 255 apart, at ${apart[0].where}`)
      assert.ok(apart.length >= 45, `only ${apart.length} squares`)
      assert.equal(off.length, 0, `${theme}: ${off.length} of ${apart.length} squares are more than 10 apart, at most ${apart[0].by.toFixed(1)} at ${apart[0].where}`)
      await t.context.close()
    }
  }
}

// Where there is only sky at every place on the page: x, y, width and height, away from the sun, the moon, the clouds and the stars.
const SKY = {
  computer: { light: [[226, 0, 300, 228], [638, 0, 398, 166], [0, 0, 226, 84]], dark: [[458, 190, 94, 94], [678, 94, 72, 118], [1154, 58, 128, 64], [284, 120, 114, 56]] },
  tablet: { light: [[0, 0, 726, 180], [122, 224, 396, 118]], dark: [[174, 0, 476, 70], [324, 84, 410, 40], [54, 0, 116, 88], [342, 218, 72, 118]] },
  phone: { light: [[0, 0, 123, 93], [95, 93, 51, 94], [123, 0, 43, 60], [0, 136, 49, 48]], dark: [[347, 152, 43, 52], [316, 166, 28, 53], [289, 68, 29, 46], [212, 135, 54, 23]] },
  'narrow phone': { light: [[65, 0, 65, 36], [0, 0, 40, 36]], dark: [[321, 2, 39, 47], [292, 15, 25, 48], [319, 61, 32, 20]] },
  'small phone': { light: [[78, 21, 41, 79], [0, 60, 39, 39], [0, 0, 100, 21], [58, 60, 20, 54]], dark: [[260, 84, 60, 39], [175, 52, 32, 27], [238, 4, 22, 42], [178, 22, 28, 28], [293, 27, 27, 29]] },
}
const PHONES = { 'narrow phone': { ...WINDOWS.phone, viewport: { width: 360, height: 640 } }, 'small phone': { ...WINDOWS.phone, viewport: { width: 320, height: 640 } } }
for (const [name, options] of Object.entries({ ...WINDOWS, ...PHONES })) {
  for (const theme of ['light', 'dark']) {
    scenarios[`a season turns into the next in small steps, ${name}, ${theme}`] = async ({ browser }) => {
      const t = await opened(browser, options, theme)
      const { width } = options.viewport
      await t.home()
      await t.through()
      if (theme === 'dark') await isIn(t, 'night', true)
      await alone(t)
      // Squares of 16 pixels, whose means leave out the dots the sky is made of. On the smallest window, where the least
      // can be told apart, every other one, and from four starts: where a step begins makes a difference of a tenth.
      const [every, starts] = name === 'small phone' ? [2, [0.0005, 0.004, 0.0055, 0.0075]] : [7, [0]]
      const squares = SKY[name][theme].flatMap(([x, y, w, h]) =>
        Array.from({ length: Math.ceil((h - 15) / every) }, (_, j) => Array.from({ length: Math.ceil((w - 15) / every) }, (_, i) => [x + i * every, y + j * every])).flat())
      const high = Math.max(...squares.map(([, y]) => y)) + 16
      const colours = async (at) => {
        await t.to(at)
        const data = await shown(t, high)
        // Sums of everything up and to the left, so that a square takes four of them.
        const row = (width + 1) * 3
        const sums = new Float64Array(row * (high + 1))
        for (let y = 0; y < high; y++) for (let i = 0; i < width * 3; i++) sums[(y + 1) * row + i + 3] = sums[(y + 1) * row + i] + sums[y * row + i + 3] - sums[y * row + i] + data[y * width * 3 + i]
        return squares.map(([x, y]) => [0, 1, 2].map((c) => {
          const [a, b] = [y * row + x * 3 + c, (y + 16) * row + x * 3 + c]
          return (sums[b + 48] - sums[b] - sums[a + 48] + sums[a]) / 256
        }))
      }
      const apart = (a, b) => Math.hypot(...a.map((v, c) => v - b[c]))
      const middles = []
      for (const at of [0.07, 0.375, 0.625, 0.84]) middles.push(await colours(at))
      let worst = { share: 0 }
      for (let turn = 1; turn < 4; turn++) {
        const [before, after] = [middles[turn - 1], middles[turn]]
        for (const start of starts) {
          let last = before
          for (let i = 0; i <= 17; i++) {
            const at = turn / 4 - 0.08 + start + i / 100
            const now = i < 17 ? await colours(at) : after
            now.forEach((colour, k) => {
              // A step of one in 255 is the smallest there is.
              if (colour.every((v, c) => Math.abs(v - last[k][c]) <= 1)) return
              const share = apart(colour, last[k]) / apart(before[k], after[k])
              if (share > worst.share) worst = { share, where: `up to ${(at * 100).toFixed(2)}%, ${squares[k]}` }
            })
            last = now
          }
        }
      }
      console.log(`        at most ${(worst.share * 100).toFixed(1)}% of a turn at once, ${worst.where}`)
      assert.ok(worst.share <= 0.2, `${(worst.share * 100).toFixed(1)}% of a turn at once, ${worst.where}`)
      assert.deepEqual(t.problems, [])
      await t.context.close()
    }
  }
}

/** The season's colour laid over the campus: that it is the last thing in it and covers it, and has the colour of `season`. */
async function washed({ page }, theme, season) {
  const [r, g, b, alpha] = WASH[theme][season]
  const there = await page.evaluate(() => {
    const wash = document.querySelector('[data-scene-wash]')
    const [box, all] = [wash, wash.parentElement].map((e) => e.getBoundingClientRect())
    const colour = getComputedStyle(wash).backgroundColor
    const [r, g, b, alpha] = colour.match(/[\d.]+/g).map(Number)
    return { colour: [r, g, b].map((v) => Math.round(colour.startsWith('rgb') ? v : v * 255)), alpha, last: wash === wash.parentElement.lastElementChild, covers: box.width === all.width && box.height === all.height }
  })
  assert.deepEqual(there, { colour: [r, g, b], alpha, last: true, covers: true }, `${theme}, ${season}`)
}
for (const [name, options] of Object.entries(WINDOWS)) {
  scenarios[`the season's colour changes with the season and the theme, ${name}`] = async ({ browser }) => {
    const t = await opened(browser, options)
    await t.home()
    for (const [season, at] of Object.entries(MIDDLES)) {
      await t.to(at)
      await washed(t, 'day', season)
      await press(t)
      await washed(t, 'night', season)
      await press(t)
    }
    await t.context.close()
  }
  scenarios[`the season's colour is there without pictures, motion or script, ${name}`] = async ({ browser }) => {
    let t = await opened(browser, options, 'dark')
    await t.page.route('**/home-scene/*', (r) => r.abort())
    await t.home()
    for (const [season, at] of Object.entries(MIDDLES)) {
      await t.to(at)
      await washed(t, 'night', season)
    }
    await t.context.close()

    t = await opened(browser, { ...options, reducedMotion: 'reduce' })
    await t.home()
    await t.to(0.9)
    await washed(t, 'day', 'spring')
    await press(t)
    await washed(t, 'night', 'spring')
    await t.context.close()

    // What is there without script is also there before it has run, then in the theme of the page.
    const context = await browser.newContext({ ...options, javaScriptEnabled: false })
    const page = await context.newPage()
    await page.goto(ORIGIN)
    await washed({ page }, 'night', 'spring')
    await page.evaluate(() => (document.documentElement.dataset.theme = 'light'))
    await washed({ page }, 'day', 'spring')
    await context.close()
  }
}

/** Everything that waits to be seen is there, the title stands on its first line, and stays there. */
async function settled(t) {
  await t.through()
  await t.page.waitForTimeout(1000)
  await t.page.locator('[data-hero-title]').dispatchEvent('pointerenter')
  await t.page.evaluate(() => document.querySelectorAll('[data-hero-title] .line').forEach((l, i) => l.toggleAttribute('data-current', i === 0)))
}
for (const [name, options] of Object.entries({ ...WINDOWS, ...PHONES })) {
  for (const theme of ['light', 'dark']) {
    scenarios[`words can be read on the campus, ${name}, ${theme}`] = async ({ browser }) => {
      const t = await opened(browser, options, theme)
      await t.home()
      await settled(t)
      // Not the live picture of the school, a card whose people move.
      const words = await wordsOf(t.page, '[data-home-scene]', '[data-live-preview]')
      const seen = new Set()
      const through = new Set()
      let worst = { ratio: 21, need: 1 }
      const measure = async (where) => {
        for (const line of await words()) {
          if (line.tab) seen.add(`${line.words}, ${where.split(', ')[1] ?? ''}`)
          if (!line.through) continue
          assert.ok(line.ratio >= line.need, `${where}: ${line.ratio.toFixed(2)} for ${line.words}`)
          assert.ok(!line.tab, `${where}: the campus shows through the tab ${line.words}`)
          through.add(line.words)
          if (line.ratio / line.need < worst.ratio / worst.need) worst = { ...line, where }
        }
      }
      for (let i = 0; i <= 20; i++) {
        await t.to(i / 20)
        await measure(`${i * 5}%`)
        // The tabs, where they do not all fit, also in the middle and at their end.
        for (const [at, part] of [['middle', 0.5], ['end', 1]]) {
          const moved = await t.page.locator('[data-enroll-switch] .ui-segmented').evaluate(async (tabs, part) => {
            const { top, bottom } = tabs.getBoundingClientRect()
            const room = tabs.scrollWidth - tabs.clientWidth
            if (room <= 1 || top < 0 || bottom > innerHeight) return false
            tabs.scrollLeft = room * part
            for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame)
            return true
          }, part)
          if (moved) await measure(`${i * 5}%, tabs at the ${at}`)
        }
        await t.page.locator('[data-enroll-switch] .ui-segmented').evaluate((tabs) => (tabs.scrollLeft = 0))
      }
      await t.to(0)
      for (let i = 1; i < 6; i++) {
        await t.page.evaluate((i) => document.querySelectorAll('[data-hero-title] .line').forEach((l, j) => l.toggleAttribute('data-current', i === j)), i)
        await measure(`title ${i + 1}`)
      }
      assert.ok(through.size > 25, `${through.size} pieces of text with the campus behind them`)
      if (options.viewport.width <= 360) for (const at of ['', 'tabs at the middle', 'tabs at the end']) assert.ok(seen.has(`LangBot, ${at}`), `LangBot was seen, ${at}`)
      console.log(`        worst ${worst.ratio.toFixed(2)} (${worst.need}): ${worst.words}, ${worst.where}`)
      await t.context.close()
    }
  }
}

scenarios['the campus does not count as a shift of the page when it comes'] = async ({ browser }) => {
  for (const options of [WINDOWS.computer, WINDOWS.phone]) {
    const t = await opened(browser, options)
    await t.context.addInitScript(() => {
      window.shifts = []
      new PerformanceObserver((list) => {
        for (const { sources } of list.getEntries()) shifts.push(...sources.map(({ node }) => node).filter((n) => n?.parentElement?.closest('[data-home-scene]')).map((n) => Object.keys(n.dataset).join()))
      }).observe({ type: 'layout-shift', buffered: true })
    })
    await t.home()
    assert.ok(await t.scene())
    assert.deepEqual(await t.page.evaluate(() => shifts), [])
    await t.context.close()
  }
}

scenarios['the notice of the new name lies over the campus'] = async ({ browser }) => {
  const t = await opened(browser, WINDOWS.computer)
  await t.home()
  await t.page.evaluate(() => (document.querySelector('[data-rename]').hidden = false))
  await t.to(0)
  const notice = t.page.locator('[data-rename]')
  const [r, g, b] = await sharp(await notice.screenshot()).extract({ left: 20, top: 8, width: 1, height: 1 }).removeAlpha().raw().toBuffer()
  const own = (await notice.evaluate((e) => getComputedStyle(e).backgroundColor)).match(/[\d.]+/g).map((v) => v * 255)
  for (const [i, v] of [r, g, b].entries()) near(v, own[i], 2, 'its colour')
  await t.context.close()
}

scenarios['the footer is a card with the campus around it'] = async ({ browser }) => {
  for (const [name, options] of Object.entries(WINDOWS)) {
    for (const theme of ['light', 'dark']) {
      const t = await opened(browser, options, theme)
      await t.home()
      await t.to(1)
      const { card, faq, words, room } = await t.page.evaluate(() => {
        const look = (e) => {
          const s = getComputedStyle(e)
          return ['backgroundColor', 'borderRadius', 'borderTopColor', 'borderTopWidth', 'borderTopStyle', 'boxShadow'].map((k) => s[k])
        }
        const inside = document.querySelector('.site-footer .cols')
        const box = inside.getBoundingClientRect()
        const words = [...document.querySelectorAll('.site-footer :is(a, p)')].map((e) => e.getBoundingClientRect())
        return {
          card: look(inside),
          faq: look(document.querySelector('[data-faq-list]')),
          words: words.every((r) => r.left > box.left && r.right < box.right && r.top > box.top && r.bottom < box.bottom),
          room: { left: box.left, right: document.documentElement.clientWidth - box.right, below: innerHeight - box.bottom },
        }
      })
      assert.deepEqual(card, faq)
      assert.ok(words, 'all of its words are on the card')
      assert.ok(room.left >= 12 && room.right >= 12 && room.below >= 40, `${name}: ${JSON.stringify(room)}`)
      assert.equal(await t.page.locator('[data-dado]').isVisible(), false)
      await t.context.close()
    }
  }
}

// Two at a time, since one scenario has a second browser.
await runAll({ scenarios, waits: (name) => /lies|same place|one picture|words can/.test(name), shots, file: 'home-scene.mjs', lots: 2 }, async ({ browser, get, withScrollbars }) => {
  await get('/mock/crowd?reset=1')
  return { ...(await visitor(browser)), browser, withScrollbars }
})
