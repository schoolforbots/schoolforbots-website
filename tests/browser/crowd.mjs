// The homepage's group photo in the computer's own Chrome (or Edge), against the mock school: what only a browser can
// show, above all that everybody can be seen, and that it is always the one under the pointer who lights up.
//   PUBLIC_SCHOOL_API=http://localhost:4352 npm run build && npm run test:crowd
//   npm run test:crowd -- F05             # only the scenarios with this in their name
//   npm run test:crowd -- --edge [F05]    # in Edge
// How fast it comes, how much it weighs and whether it moves the page: crowd-speed.mjs.
// Screenshots go to shots/crowd/ (not in git).
import assert from 'node:assert/strict'
import { join } from 'node:path'
import sharp from 'sharp'
import { flatColour, original } from '../../scripts/mock-crowd-pictures.mjs'
import { BUILT_FOR, ORIGIN, channel, lowContrast, root, runAll, timed, until, visitor, wrongLayout } from './harness.mjs'
import { turned } from './portrait-images.mjs'

const shots = join(root, 'shots', 'crowd', channel, '/')
const PC = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
const WINDOWS = { computer: PC, phone: PHONE }
const LONG = '一二三四五六七八九十甲乙丙丁戊己庚辛壬癸'
const pictures = (r) => /\/v1\/school\/crowd\/.+\.webp$/.test(r)

async function begin({ browser, get }, name, options = PC) {
  const set = (query) => get(`/mock/crowd?${query}`)
  await set('reset=1')
  await get('/mock/portraits?reset=1')
  const t = await opened(browser, options)
  return Object.assign(t, { set, get, name, another: (o = PC) => opened(browser, o) })
}

async function opened(browser, options) {
  const v = await visitor(browser, { options })
  const { page } = v
  const asked = []
  page.on('request', (r) => asked.push(new URL(r.url()).pathname))
  const photo = page.locator('[data-crowd]')
  const stage = photo.locator('[data-stage]')
  const t = {
    ...v, asked, photo, stage,
    plate: photo.locator('[data-plate]'),
    async home() {
      await v.open('/')
      await photo.waitFor()
    },
    /** Scrolled to, and every picture either there or given up. */
    async near() {
      await photo.evaluate((e) => e.scrollIntoView({ behavior: 'instant' }))
      await stage.locator('img').first().waitFor({ state: 'attached' })
      await page.waitForFunction(() => [...document.querySelectorAll('[data-stage] img')].every((i) => i.complete))
    },
    async see() {
      await t.home()
      await t.near()
    },
    /** Who is there, from the back to the front: the label, the place on the stage and on the page, the picture's ratio. */
    all: () =>
      stage.evaluate((s) => {
        const box = s.getBoundingClientRect()
        return [...s.querySelectorAll('img')].map((i) => {
          const r = i.getBoundingClientRect()
          return { label: i.getAttribute('aria-label'), id: Number(i.getAttribute('aria-label').match(/#(\d+)$/)[1]), x: r.x - box.x, y: r.y - box.y, w: r.width, h: r.height, pageX: r.x + scrollX, pageY: r.y + scrollY, natural: i.naturalWidth / i.naturalHeight }
        })
      }),
    /** The labels of those lit: one, or none. */
    lit: () => stage.evaluate((s) => [...s.querySelectorAll('[data-lit]')].map((i) => i.getAttribute('aria-label')).join()),
    /** Where a point of the stage is in the window, scrolled to first. */
    async reach(x, y) {
      await stage.evaluate((s, y) => {
        const top = s.getBoundingClientRect().top + y
        if (top < 100 || top > innerHeight - 100) scrollBy({ top: top - innerHeight / 2, behavior: 'instant' })
      }, y)
      const box = await stage.boundingBox()
      return [box.x + x, box.y + y]
    },
    point: async (x, y) => page.mouse.move(...(await t.reach(x, y))),
    tap: async (x, y) => page.touchscreen.tap(...(await t.reach(x, y))),
    /** The stage as it looks: `at(x, y)` is the colour there. */
    async pixels(name) {
      const { data, info } = await sharp(await stage.screenshot(name ? { path: `${shots}${name}.png` } : {})).removeAlpha().raw().toBuffer({ resolveWithObject: true })
      return { ...info, at: (x, y) => data.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3) }
    },
    shot: (name) => photo.screenshot({ path: `${shots}${name}.png` }),
    height: () => page.evaluate(() => document.documentElement.scrollHeight),
    /** Gone: no title and no room, the page as high as with a school that has none. */
    async gone() {
      await until(async () => !(await photo.isVisible()), 'still there')
      assert.equal(await photo.evaluate((e) => e.getClientRects().length), 0)
    },
  }
  return t
}

const near = (a, b, by) => a.every((v, i) => Math.abs(v - b[i]) <= by)
const headOf = (p) => [p.x + p.w / 2, p.y + p.h * 0.15]

const scenarios = {
  'E07 five are none, six are a photo': async (t) => {
    await t.set('count=5')
    await t.open('/')
    await t.page.locator('[data-school-stats][data-state="ready"]').waitFor()
    await t.gone()
    const without = await t.height()
    await t.set('count=6')
    await t.see()
    assert.equal((await t.all()).length, 6)
    assert((await t.height()) > without + 300)
  },
  'E08 the last 300 of 301, and how many more': async (t) => {
    await t.set('count=301')
    await t.home()
    const [before, room] = [await t.height(), await t.photo.locator('[data-more]').boundingBox()]
    assert(room.height > 15, 'room kept for the line')
    await t.near()
    const all = await t.all()
    assert.equal(all.length, 300)
    assert.deepEqual(new Set(all.map((p) => p.id)), new Set(Array.from({ length: 300 }, (_, i) => 101 + i)))
    assert.equal(await t.photo.locator('[data-more]').innerText(), '还有 1 位没有显示')
    assert.equal(await t.height(), before)
    await t.set('count=300')
    await t.see()
    assert.equal((await t.photo.locator('[data-more]').innerText()).trim(), '')
  },
  'F01 right after the hero, whose two buttons are in the first window': async (t) => {
    for (const [name, options] of Object.entries(WINDOWS)) {
      const v = await t.another(options)
      await v.home()
      for (const label of ['报名入学', '校园全景']) {
        const box = await v.page.locator('[data-home-hero]').getByRole('link', { name: label, exact: true }).boundingBox()
        assert(box.y > 0 && box.y + box.height <= options.viewport.height, `${name}: ${label} at ${box.y}`)
      }
      assert(await v.photo.evaluate((e) => document.querySelector('[data-home-hero] ~ section') === e && e.getBoundingClientRect().top > innerHeight))
      assert.equal(await v.photo.locator('h2').innerText(), '同学大合照')
      await v.context.close()
    }
  },
  'F09 nothing moves when one lights up': async (t) => {
    await t.set('count=30')
    for (const reducedMotion of ['reduce', 'no-preference']) {
      const v = await t.another({ ...PC, reducedMotion })
      await v.see()
      const before = await v.all()
      const one = before[20]
      await v.point(...headOf(one))
      assert.equal(await v.lit(), one.label)
      const after = await v.all()
      assert.deepEqual(after.map((p) => [p.x, p.y, p.w, p.h]), before.map((p) => [p.x, p.y, p.w, p.h]))
      assert.equal(await v.plate.innerText(), one.label)
      assert.equal(await v.stage.evaluate((s) => s.getAnimations({ subtree: true }).length), 0)
      await v.context.close()
    }
  },
  'F10 a name is only words': async (t) => {
    const odd = ['<b>阿橘</b>', '"双"引号', "'单'引号", '<img src=x onerror=alert(1)>', '&lt;b&gt;', '小鱼']
    await t.set(`count=6&names=${encodeURIComponent(odd.join('|'))}`)
    await t.see()
    for (const p of await t.all()) {
      const name = `${odd[p.id - 101]} #0${p.id}`
      assert.equal(p.label, name)
      await t.point(...headOf(p))
      assert.equal(await t.plate.evaluate((e) => e.textContent), name)
      assert.equal(await t.plate.evaluate((e) => e.childElementCount), 0)
      if (p.id === 104) await t.shot('F10-name')
    }
    assert(!t.asked.includes('/x'))
  },
  'G02 no picture before it is near': async (t) => {
    await t.set('count=120')
    for (const options of Object.values(WINDOWS)) {
      const v = await t.another(options)
      await v.home()
      await v.page.waitForLoadState('load')
      await v.page.waitForTimeout(1500)
      assert.deepEqual(v.asked.filter((p) => p.startsWith('/v1/school/crowd')), [])
      assert.equal(v.asked.filter((p) => p === '/v1/school/stats').length, 1)
      await v.near()
      assert.equal(v.asked.filter(pictures).length, 120)
      await v.context.close()
    }
    const high = await t.another({ viewport: { width: 1440, height: 2400 } })
    await high.home()
    await high.stage.locator('img').first().waitFor({ state: 'attached' })
    await high.page.waitForFunction(() => [...document.querySelectorAll('[data-stage] img')].every((i) => i.naturalWidth))
    assert.equal((await high.all()).length, 120)
    assert.equal(await high.page.evaluate(() => scrollY), 0)
    await high.page.screenshot({ path: `${shots}G02-high-window.png` })
  },
  'G06 the school does not say who, or is one before it': async (t) => {
    await t.set('count=old')
    await t.open('/')
    await t.page.locator('[data-school-stats][data-state="ready"]').waitFor()
    await t.gone()
    const without = await t.height()
    assert.deepEqual(t.asked.filter((p) => p.startsWith('/v1/school/crowd')), [])
    for (const fault of ['500', 'cut', 'garbage', 'hang']) {
      await t.set(`count=120&fault=list:${fault}`)
      await t.home()
      await t.photo.evaluate((e) => e.scrollIntoView({ behavior: 'instant' }))
      const took = await timed(() => t.gone())
      assert(took < 7000, `${fault}: ${took} ms`)
      assert.equal(await t.height(), without, fault)
      assert.deepEqual(t.asked.filter(pictures), [])
    }
    // The numbers themselves: not there, and never there.
    for (const answer of [(r) => r.fulfill({ status: 500 }), () => {}]) {
      await t.page.route('**/v1/school/stats', answer)
      await t.open('/')
      await t.page.locator('[data-school-stats][data-state="unreachable"]').waitFor()
      await t.gone()
      await t.page.unroute('**/v1/school/stats')
    }
    await t.page.screenshot({ path: `${shots}G06-none.png` })
  },
  'G06 an answer after it went changes nothing': async (t) => {
    await t.set('count=120&fault=list:held')
    await t.home()
    await t.photo.evaluate((e) => e.scrollIntoView({ behavior: 'instant' }))
    await until(async () => (await t.set('')).held === 1, 'not asked')
    await t.gone()
    const without = await t.height()
    await t.set('fault=none&release=1')
    await t.page.waitForTimeout(500)
    await t.gone()
    assert.equal(await t.height(), without)
    assert.deepEqual(t.asked.filter(pictures), [])
    // The numbers after their five seconds: the same.
    const numbers = await t.stop('**/v1/school/stats')
    await t.open('/')
    await numbers.asked
    await t.page.locator('[data-school-stats][data-state="unreachable"]').waitFor()
    const unreachable = await t.height()
    numbers.go()
    await t.page.waitForTimeout(500)
    await t.gone()
    assert.equal(await t.height(), unreachable)
  },
  'G06 the list there and the pictures not yet': async (t) => {
    await t.set('count=30&fault=picture:held')
    await t.home()
    await t.photo.evaluate((e) => e.scrollIntoView({ behavior: 'instant' }))
    await until(async () => (await t.set('')).held === 6, 'not asked')
    const height = await t.height()
    const empty = await t.pixels('G06-pictures-late')
    for (let y = 0; y < empty.height; y += 3) for (let x = 0; x < empty.width; x += 3) assert(near(empty.at(x, y), [255, 255, 255], 2), `something at ${x}, ${y}`)
    await t.point(300, 200)
    assert.equal(await t.lit(), '')
    await t.set('fault=none&release=1')
    await t.near()
    assert.equal((await t.all()).length, 30)
    assert.equal(await t.height(), height)
  },
  'G07 one picture missing': async (t) => {
    // The first by the arrow keys is among them.
    await t.set('count=30')
    await t.see()
    const before = await t.all()
    const gone = [before[0], before[1], before[25]]
    // A visitor of its own each time: a picture that came before would be shown from the browser's cache.
    await t.context.close()
    await t.set(`missing=${gone.map((p) => p.id - 101)}`)
    t = Object.assign(await t.another(), { set: t.set, another: t.another })
    await t.see()
    const after = await t.all()
    assert.deepEqual(after.map((p) => [p.label, p.x, p.y]), before.filter((p) => !gone.includes(p)).map((p) => [p.label, p.x, p.y]))
    assert(await t.stage.evaluate((s) => [...s.querySelectorAll('img')].every((i) => i.naturalWidth)))
    for (const p of after.slice(0, 8)) {
      await t.point(...headOf(p))
      assert.equal(await t.lit(), p.label)
    }
    assert.equal(await t.stage.locator('[tabindex="0"]').getAttribute('aria-label'), after[0].label)
    await t.shot('G07-missing')
    // All of them: nothing is left to show.
    await t.set(`missing=${Array.from({ length: 30 }, (_, i) => i)}`)
    const none = await t.another()
    await none.home()
    await none.photo.evaluate((e) => e.scrollIntoView({ behavior: 'instant' }))
    await none.gone()
  },
  'G07 the one the keyboard is on does not come': async (t) => {
    await t.set('count=30&fault=picture:held')
    await t.home()
    await t.stage.scrollIntoViewIfNeeded()
    await until(async () => (await t.set('')).held === 6, 'not asked')
    const [first, second] = await t.all()
    await t.stage.locator('[tabindex="0"]').focus()
    assert.equal(await t.lit(), first.label)
    await t.page.evaluate(() => document.activeElement.dispatchEvent(new Event('error')))
    assert.equal(await t.lit(), second.label)
    assert.equal(await t.page.evaluate(() => document.activeElement.getAttribute('aria-label')), second.label)
    await t.set('fault=none&release=1')
  },
  'G08 without script': async (t) => {
    await t.set('count=120')
    const v = await t.another({ ...PC, javaScriptEnabled: false })
    await v.open('/')
    assert.equal(await v.photo.isVisible(), false)
    const [hero, next] = [await v.page.locator('[data-home-hero]').boundingBox(), await v.page.locator('section.home-section').nth(1).boundingBox()]
    assert(Math.abs(hero.y + hero.height - next.y) < 1, 'room left between the hero and the next section')
    for (const title of ['在学校的一天', '常见问题']) assert(await v.page.getByRole('heading', { name: title }).isVisible())
  },
  'H02 closed, and open again': async (t) => {
    await t.get('/mock/portraits?school=closed')
    await t.open('/')
    await t.page.locator('[data-school-stats][data-state="ready"]').waitFor()
    await t.gone()
    await t.get('/mock/portraits?school=open')
    await t.see()
    assert.equal((await t.all()).length, 30)
  },
  'H06 only the site and the school are asked': async (t) => {
    await t.set('count=120')
    await t.see()
    await t.point(...headOf((await t.all())[60]))
    assert.deepEqual([...t.hosts].sort(), [new URL(ORIGIN).host, `localhost:${BUILT_FOR}`].sort())
  },
  'J5 what a parent sees before handing in is what the photo shows': async (t) => {
    const { page } = t
    await t.signIn('jia@example.com', '/portrait/')
    const card = page.locator('[data-student="12"]')
    await card.waitFor()
    let n = 0
    for (const [name, file, buffer] of (await turned()).filter(([name]) => /upright|turned \((6|5)\)|glow/.test(name))) {
      if (++n === 5) await t.get('/mock/portraits?later=24')
      if (page.url() !== `${ORIGIN}/portrait/`) await t.open('/portrait/')
      await card.locator('input[type="file"]').setInputFiles({ name: file, mimeType: 'application/octet-stream', buffer })
      await card.locator('[data-submit]').waitFor()
      const preview = await card.locator('.preview canvas, .preview img').first().evaluate(async (e) => {
        const c = Object.assign(document.createElement('canvas'), { width: 100, height: 100 })
        c.getContext('2d').drawImage(e, 0, 0, 100, 100)
        return { ratio: (e.naturalWidth ?? e.width) / (e.naturalHeight ?? e.height), px: [...c.getContext('2d').getImageData(0, 0, 100, 100).data] }
      })
      await card.locator('input[type="checkbox"]').check()
      await card.locator('[data-submit]').click()
      await card.locator('.standing', { hasText: '等审核' }).waitFor()
      const { pictures: handed } = await t.get('/mock/portraits')
      await t.get(`/mock/portraits?approve=${handed.at(-1).id}`)
      await t.see()
      const shown = await t.stage.locator('img[aria-label$="#0012"]').evaluate((e) => {
        const c = Object.assign(document.createElement('canvas'), { width: 100, height: 100 })
        c.getContext('2d').drawImage(e, 0, 0, 100, 100)
        const r = e.getBoundingClientRect()
        return { ratio: r.width / r.height, px: [...c.getContext('2d').getImageData(0, 0, 100, 100).data] }
      })
      assert(Math.abs(shown.ratio - preview.ratio) < 0.01, `${name}: ${shown.ratio} and ${preview.ratio}`)
      // The middle of each quarter, each of a colour of its own, and the very edges, clear if more was cut or kept.
      for (const [x, y] of [[25, 25], [75, 25], [25, 75], [75, 75], [2, 25], [97, 75], [25, 2], [75, 97]]) {
        const at = (y * 100 + x) * 4
        assert(near(shown.px.slice(at, at + 4), preview.px.slice(at, at + 4), 24), `${name} at ${x}, ${y}: ${shown.px.slice(at, at + 4)} and ${preview.px.slice(at, at + 4)}`)
      }
    }
    assert(n >= 4)
  },
  'J9 the rename notice from December 21 until January 21, by the clock of the computer': async (t) => {
    const notice = (v) => v.page.locator('[data-rename]')
    for (const [at, shows] of [
      ['2026-12-20T23:59:59+08:00', false],
      ['2026-12-21T00:00:00+08:00', true],
      ['2027-01-20T23:59:59+08:00', true],
      ['2027-01-21T00:00:00+08:00', false],
    ]) {
      const v = await t.another()
      await v.page.clock.setFixedTime(new Date(at))
      await v.open('/')
      assert.equal(await notice(v).isVisible(), shows, at)
      if (shows) {
        assert.equal((await notice(v).innerText()).trim(), '机器人网校更名为机器人校园，学生的学籍和插件设置都保留，无需重新报名。')
        await notice(v).getByRole('button', { name: '关闭改名通知' }).click()
        assert.equal(await notice(v).isVisible(), false)
        await v.open('/')
        assert.equal(await notice(v).isVisible(), false, 'closed, and open again')
      }
      await v.context.close()
    }
  },
  'gone from the page while the pictures come, and back': async (t) => {
    await t.set('count=30&fault=picture:held')
    await t.home()
    await t.photo.evaluate((e) => e.scrollIntoView({ behavior: 'instant' }))
    await until(async () => (await t.set('')).held === 6, 'not asked')
    await t.page.locator('[data-home-hero] a', { hasText: '校园全景' }).click()
    await t.page.waitForURL('**/live/')
    await t.set('fault=none&release=1')
    await t.back()
    await t.photo.waitFor()
    await t.near()
    await t.page.waitForFunction(() => document.querySelectorAll('[data-stage] img').length === 30)
    assert.equal(await t.stage.evaluate((s) => [...s.querySelectorAll('img')].filter((i) => i.naturalWidth).length), 30)
    const one = (await t.all())[12]
    await t.point(...headOf(one))
    assert.equal(await t.lit(), one.label)
  },
  'another size of window, with one lit': async (t) => {
    await t.set('count=120')
    await t.see()
    const one = (await t.all())[50]
    await t.stage.locator('[tabindex="0"]').focus()
    for (let i = 0; i < 50; i++) await t.page.keyboard.press('ArrowRight')
    assert.equal(await t.lit(), one.label)
    for (const width of [768, 390, 320, 1440]) {
      await t.page.setViewportSize({ width, height: 900 })
      await t.page.waitForTimeout(200)
      const { w, h } = await t.stage.evaluate((s) => ({ w: s.clientWidth, h: s.clientHeight }))
      for (const p of await t.all()) assert(p.x >= -1 && p.x + p.w <= w + 1 && p.y >= -1 && p.y + p.h <= h + 1, `${width}: ${p.label} is off the stage`)
      const [plate, stage] = [await t.plate.boundingBox(), await t.stage.boundingBox()]
      assert(plate.x >= stage.x - 1 && plate.x + plate.width <= stage.x + stage.width + 1, `${width}: the name is off the stage`)
      assert.equal(await t.lit(), one.label)
    }
    assert.deepEqual(await t.all(), await (await t.near(), t.all()))
  },
}

for (const [where, options] of Object.entries(WINDOWS)) {
  scenarios[`F02 any number of any pictures, ${where}`] = async (t) => {
    for (const [kind, count] of [['colour', 6], ['colour', 30], ['colour', 120], ['colour', 300], ['wide', 30]]) {
      await t.set(`pictures=${kind}&count=${count}`)
      const v = await t.another(options)
      await v.see()
      const all = await v.all()
      assert.equal(all.length, count)
      const { w, h } = await v.stage.evaluate((s) => ({ w: s.clientWidth, h: s.clientHeight }))
      for (const p of all) {
        assert(p.x >= -1 && p.x + p.w <= w + 1 && p.y >= 0 && p.y + p.h <= h, `${kind} ${count}: ${p.label} is off the stage`)
        assert(Math.abs(p.w / p.h / p.natural - 1) < 0.02, `${p.label} is ${p.w / p.h}, the picture ${p.natural}`)
      }
      if (kind === 'wide') assert(all.every((p) => Math.abs(p.w / p.h - 1.2) < 0.001))
      assert.equal(await v.page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0)
      await v.shot(`F02-${where}-${kind}-${count}`)
      await v.context.close()
    }
  }

  for (const count of [6, 30, 120, 300])
    scenarios[`F03 J10 everybody can be seen, ${where}, ${count}`] = async (t) => {
      await t.set(`pictures=flat&count=${count}`)
      const v = await t.another(options)
      await v.see()
      const all = await v.all()
      const looks = await v.pixels(`F03-${where}-${count}`)
      let least = 1
      for (const p of all) {
        const colour = flatColour(p.id - 101)
        const [w, h] = [Math.round(p.w), Math.round(p.h)]
        const alone = await sharp(await original('flat', p.id - 101)).resize(w, h, { fit: 'fill' }).flatten({ background: '#fff' }).raw().toBuffer()
        let [whole, seen] = [0, 0]
        for (let y = 0; y < Math.floor(h * 0.3); y++)
          for (let x = 0; x < w; x++) {
            if (near(alone.subarray((y * w + x) * 3, (y * w + x) * 3 + 3), colour, 12)) whole++
            const [sx, sy] = [Math.round(p.x) + x, Math.round(p.y) + y]
            if (sx < looks.width && near(looks.at(sx, sy), colour, 12)) seen++
          }
        least = Math.min(least, seen / whole)
      }
      const each = Math.min(...all.map((p) => p.h))
      const whole = (await v.photo.boundingBox()).height
      console.log(`        ${where}, ${count}: each ${each.toFixed(1)} high, the top 30% shows at least ${(least * 100).toFixed(1)}%, the whole section ${whole.toFixed(1)} high`)
      assert(each >= (where === 'phone' ? 64 : 96))
      assert(least >= 0.8)
      assert(whole <= (where === 'phone' ? 1266 : 900))
      assert.equal(await v.page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0)
    }

  scenarios[`F06 the name of whoever is at the edge, ${where}`] = async (t) => {
    for (const count of [30, 120, 300]) {
      await t.set(`pictures=flat&count=${count}&names=${encodeURIComponent([LONG, 'WWWWWWWWWWWWWWWWWWWW'].join('|'))}`)
      const v = await t.another(options)
      await v.see()
      const all = await v.all()
      const most = (of) => all.reduce((a, b) => (of(b) > of(a) ? b : a))
      for (const p of [most((q) => -q.x), most((q) => q.x), most((q) => -q.y), most((q) => q.y), most((q) => q.y + q.x)]) {
        await (where === 'phone' ? v.tap(...headOf(p)) : v.point(...headOf(p)))
        assert.equal(await v.lit(), p.label)
        const plate = await v.plate.boundingBox()
        const stage = await v.stage.boundingBox()
        assert.equal(await v.plate.evaluate((e) => e.textContent), p.label)
        assert(plate.x >= 0 && plate.x + plate.width <= options.viewport.width && plate.y >= 0 && plate.y + plate.height <= options.viewport.height, `${count} ${p.label}: outside the window`)
        assert(plate.y - stage.y >= p.y + p.h * 0.3 - 1, `${count} ${p.label}: over the top 30%`)
        assert(plate.y - stage.y + plate.height <= p.y + p.h + 1, `${count} ${p.label}: ends below the student`)
        assert(await v.plate.evaluate((e) => e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight), 'cut off')
        // All of the one who is lit is there, in front of everybody, but for the name.
        const looks = await v.pixels()
        const colour = flatColour(p.id - 101)
        const [w, h] = [Math.round(p.w), Math.round(p.h)]
        const alone = await sharp(await original('flat', p.id - 101)).resize(w, h, { fit: 'fill' }).flatten({ background: '#fff' }).raw().toBuffer()
        let [whole, seen] = [0, 0]
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++) {
            const [sx, sy] = [Math.round(p.x) + x, Math.round(p.y) + y]
            if (sy >= plate.y - stage.y - 1 && sy <= plate.y - stage.y + plate.height + 1) continue
            if (sx >= looks.width || sy >= looks.height) continue
            // Not the smoothed outline: two pixels in from it.
            const own = (x, y) => x >= 0 && x < w && y >= 0 && y < h && near(alone.subarray((y * w + x) * 3, (y * w + x) * 3 + 3), colour, 12)
            if (![[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].every(([a, b]) => own(x + a, y + b))) continue
            whole++
            if (near(looks.at(sx, sy), colour, 12)) seen++
          }
        if (seen / whole <= 0.99) await v.stage.screenshot({ path: `${shots}F06-FAILED-${where}-${count}-${p.id}.png` })
        assert(whole > 200 && seen / whole > 0.99, `${count} ${p.label}: only ${seen} of ${whole} pixels in front`)
      }
      if (count === 300) await v.shot(`F06-${where}-${count}`)
      await v.context.close()
    }
  }

  for (const count of [30, 120, 300])
    scenarios[`F05 it is the one under the pointer, ${where}, ${count}`] = async (t) => {
      await t.set(`pictures=flat&count=${count}`)
      const v = await t.another(where === 'phone' ? { viewport: PHONE.viewport } : options)
      await v.see()
      const all = await v.all()
      const looks = await v.pixels()
      const colours = all.map((p) => flatColour(p.id - 101))
      /** Whom the stage with nobody lit shows at a point: a place in `all`, -1 for nobody, or null within 2 pixels of an outline. */
      const shown = (x, y) => {
        const who = (c) => (near(c, [255, 255, 255], 6) ? -1 : (colours.findIndex((k) => near(c, k, 14)) + 1 || null) && colours.findIndex((k) => near(c, k, 14)))
        const it = who(looks.at(x, y))
        if (it === null) return null
        for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (who(looks.at(x + dx, y + dy)) !== it) return null
        return it
      }
      const inside = (p, x, y) => x > p.x + 3 && x < p.x + p.w - 3 && y > p.y + 3 && y < p.y + p.h - 3
      /** Whether the outline of a flat figure is at a point of its picture: its body, below the arms' top and above the legs. */
      const body = (p, x, y) => inside(p, x, y) && Math.abs(x - p.x - p.w / 2) < p.w * 0.25 && y > p.y + p.h * 0.36 && y < p.y + p.h * 0.7
      let seed = count + options.viewport.width
      const roll = (n) => (seed = (seed * 48271) % 2147483647) % n
      const tally = { overlap: 0, hole: 0, nobody: 0, covered: 0 }
      const want = { overlap: 30, hole: 20, nobody: 10, covered: 30 }
      let wrong = []
      const check = async (kind, x, y, it) => {
        await v.point(x, y)
        const [lit, expected] = [await v.lit(), it < 0 ? '' : all[it].label]
        if (lit !== expected) wrong.push(`${kind} at ${x}, ${y}: ${lit || 'nobody'}, not ${expected || 'nobody'}`)
        tally[kind]++
      }
      for (let tries = 0; tries < 60_000 && Object.keys(want).some((k) => tally[k] < want[k]); tries++) {
        const [x, y] = [4 + roll(looks.width - 8), 4 + roll(looks.height - 8)]
        const it = shown(x, y)
        if (it === null) continue
        const behind = all.findIndex((p, i) => i !== it && i < it && body(p, x, y))
        const front = all.findIndex((p, i) => i > it && inside(p, x, y))
        if (it >= 0 && behind >= 0 && tally.covered < want.covered) {
          // The one behind is lit first, and then covers this point.
          await v.point(...headOf(all[behind]))
          assert.equal(await v.lit(), all[behind].label)
          await check('covered', x, y, it)
        } else if (it >= 0 && behind >= 0 && tally.overlap < want.overlap) await check('overlap', x, y, it)
        else if (it >= 0 && front >= 0 && tally.hole < want.hole) await check('hole', x, y, it)
        else if (it < 0 && all.some((p) => inside(p, x, y)) && tally.nobody < want.nobody) await check('nobody', x, y, it)
      }
      console.log(`        ${where}, ${count}: ${JSON.stringify(tally)}, wrong ${wrong.length}`)
      assert.deepEqual(wrong, [])
      assert(tally.overlap && tally.nobody && tally.covered && tally.hole, 'not every kind of point was found')
    }
}

Object.assign(scenarios, {
  'F04 lit at once, and as before once the pointer is away': async (t) => {
    await t.set('count=120')
    await t.see()
    const before = await t.stage.screenshot()
    const one = (await t.all())[70]
    // The point is scrolled to before the clock starts.
    await t.point(...headOf(one))
    await t.page.mouse.move(2, 400)
    await t.page.waitForFunction(() => !document.querySelector('[data-stage] [data-lit]'))
    const box = await t.stage.boundingBox()
    const [x, y] = headOf(one)
    const on = await timed(async () => {
      await t.page.mouse.move(box.x + x, box.y + y)
      await t.page.waitForFunction((label) => document.querySelector('[data-stage] [data-lit]')?.getAttribute('aria-label') === label, one.label)
    })
    assert.equal(await t.plate.innerText(), one.label)
    assert.equal(await t.stage.locator('[data-lit]').count(), 1)
    const lit = await t.stage.screenshot({ path: `${shots}F04-lit.png` })
    const off = await timed(async () => {
      await t.page.mouse.move(2, 400)
      await t.page.waitForFunction(() => !document.querySelector('[data-stage] [data-lit]') && document.querySelector('[data-plate]').hidden)
    })
    console.log(`        lit after ${on} ms, as before after ${off} ms`)
    assert(on < 300 && off < 500)
    const raw = (png) => sharp(png).removeAlpha().raw().toBuffer()
    const [a, b, c] = await Promise.all([before, lit, await t.stage.screenshot()].map(raw))
    const changed = (m, n) => m.reduce((sum, v, i) => sum + (Math.abs(v - n[i]) > 8 ? 1 : 0), 0) / m.length
    assert(changed(a, b) > 0.3, 'the others go faint')
    assert.equal(changed(a, c), 0, 'all as before')
  },
  'F07 a tap lights, another one changes it, a tap beside puts it out, and a swipe does nothing': async (t) => {
    await t.set('pictures=flat&count=120')
    const v = await t.another(PHONE)
    await v.see()
    const all = await v.all()
    const [one, two] = [all[20], all[24]]
    await v.tap(...headOf(one))
    assert.equal(await v.lit(), one.label)
    assert.equal(await v.plate.innerText(), one.label)
    await v.shot('F07-tapped')
    await v.tap(...headOf(two))
    assert.equal(await v.lit(), two.label)
    // Between the head and the shoulder of the back row: nobody.
    await v.tap(all[1].x + 2, all[1].y + 3)
    assert.equal(await v.lit(), '')
    await v.tap(...headOf(one))
    await v.page.locator('#crowd-title').tap()
    assert.equal(await v.lit(), '')
    const cdp = await v.context.newCDPSession(v.page)
    const from = await v.page.evaluate(() => scrollY)
    const box = await v.stage.boundingBox()
    const swipe = (type, ...points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((y) => ({ x: box.x + headOf(one)[0], y })) })
    await swipe('touchStart', 600)
    for (let y = 580; y >= 300; y -= 20) await swipe('touchMove', y)
    await swipe('touchEnd')
    assert((await v.page.evaluate(() => scrollY)) > from + 200, 'the page moves')
    assert.equal(await v.lit(), '')
  },
  'F08 one stop for the Tab key, everybody by the arrow keys': async (t) => {
    await t.set('count=120')
    await t.see()
    const all = await t.all()
    const { page } = t
    const on = () => page.evaluate(() => (document.activeElement.closest('[data-stage]') ? document.activeElement.getAttribute('aria-label') : null))
    await page.locator('[data-home-hero] a').last().focus()
    await page.keyboard.press('Tab')
    assert.equal(await on(), all[0].label)
    for (const p of all) {
      assert.equal(await on(), p.label)
      assert.equal(await t.lit(), p.label)
      assert.equal(await t.plate.textContent(), p.label)
      await page.keyboard.press('ArrowRight')
    }
    assert.equal(await on(), all.at(-1).label, 'stays at the last one')
    await page.keyboard.press('ArrowLeft')
    assert.equal(await on(), all.at(-2).label)
    // The pointer comes and goes; the one the keyboard is on is lit again.
    await t.point(...headOf(all[100]))
    assert.equal(await t.lit(), all[100].label)
    await page.mouse.move(2, 400)
    assert.equal(await t.lit(), all.at(-2).label)
    await page.keyboard.press('Home')
    assert.equal(await on(), all[0].label)
    await page.keyboard.press('Tab')
    assert.equal(await on(), null)
    assert.equal(await t.lit(), '')
    await page.keyboard.press('Shift+Tab')
    assert.equal(await on(), all[0].label)
    await page.keyboard.press('Escape')
    assert.equal(await t.lit(), '')
    const cdp = await t.context.newCDPSession(page)
    const { nodes } = await cdp.send('Accessibility.getFullAXTree')
    const options = nodes.filter((n) => n.role?.value === 'option' && /#\d{4}$/.test(n.name?.value))
    assert.deepEqual(options.map((n) => n.name.value), all.map((p) => p.label))
    const list = nodes.find((n) => n.role?.value === 'listbox' && n.name?.value === '同学大合照')
    assert(list)
    for (const { label } of all) assert.equal(label.match(/#\d+/g).length, 1)
  },
  'I01 I03 every width, by day and by night': async (t) => {
    await t.set(`count=301&names=${encodeURIComponent([LONG, '小鱼'].join('|'))}`)
    await Promise.all(
      ['light', 'dark'].map(async (colorScheme) => {
        const v = await t.another({ viewport: { width: 1440, height: 900 }, colorScheme })
        await v.see()
        for (const width of [320, 390, 768, 1440]) {
          await v.page.setViewportSize({ width, height: 900 })
          await v.page.waitForTimeout(150)
          await v.stage.locator('[tabindex="0"]').focus()
          assert.deepEqual(await wrongLayout(v.page, '[data-crowd]'), [], `${width} ${colorScheme}`)
          assert.deepEqual(await lowContrast(v.page, '[data-crowd]'), [], `${width} ${colorScheme}`)
          await v.shot(`I01-${width}-${colorScheme}`)
          await v.page.evaluate(() => document.activeElement.blur())
        }
        await v.context.close()
      }),
    )
  },
})

await runAll({ scenarios, waits: (n) => /^(F0[2356]|G06)/.test(n), shots, file: 'crowd.mjs', lots: 6 }, begin)
