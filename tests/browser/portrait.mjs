// Handing in a student's picture (/portrait/) in the computer's own Chrome (or Edge), against the mock school: what only
// a browser can show, above all that a picture is handed in once however often it is tried, that the page says what the
// school has, and that no parent ever sees another's.
//   PUBLIC_SCHOOL_API=http://localhost:4352 npm run build && npm run test:portrait
//   npm run test:portrait -- back             # only the scenarios with this in their name
//   npm run test:portrait -- --edge [back]    # in Edge
//   npm run test:portrait -- --slow           # also the uploads that take two minutes and a half (J3)
// Screenshots go to shots/portrait/ (not in git).
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { inspect } from '../../scripts/mock-portraits.mjs'
import { BUILT_FOR, ORIGIN, channel, lowContrast, root, runAll, timed, until, visitor, wrongLayout } from './harness.mjs'
import { bad, edge, good, goodWebp, turned } from './portrait-images.mjs'

const shots = join(root, 'shots', 'portrait', channel, '/')
const SCHOOL = `http://localhost:${BUILT_FOR}`
const JIA = 'jia@example.com'
const YI = 'yi@example.com'
const BING = 'bing@example.com'
/** The students of the first parent, and of the second. */
const [DOU, YU, TUAN] = [12, 37, 52]
const RECEIVED = '学校已经收到这张图，等审核'
const NAMES = { [DOU]: '#0012', [YU]: '#0037', [TUAN]: '#0052' }
const LOST = '没有收到学校的答复'
/** A try before got no answer: the page says that the school may have the picture, never that it was not handed in. */
const MAY = '可能已经交上'
const NOT = /没有交|没交上/
const STATE = '请重新登录，先看现在的状态'
const REJECTED = '学校已经收到这张图，审核没有通过'

/** What the page says of each reason. */
const WORDS = {
  size: '超过 5 MB',
  format: '不是 PNG 或 WebP',
  animated: '动图',
  broken: '坏了，打不开',
  dimensions: '不能超过 4096 像素',
  too_short: '至少要有 400 像素',
  too_wide: '高度的 1.2 倍',
  not_transparent: '背景不是透明的',
  empty: '整张图都是透明的',
}

async function reader(place, { context: shared, ...options } = {}) {
  const { set, get } = place
  const v = await visitor(place.browser, { context: shared, options })
  const { page, context } = v
  const posts = []
  context.on('request', (r) => {
    const { pathname, searchParams } = new URL(r.url())
    if (pathname.startsWith('/v1/parent/students/') && r.method() === 'POST') posts.push(searchParams.get('key'))
  })
  const p = page.locator('[data-portrait]')
  let line
  const t = {
    ...v, p, posts, set, get,
    gate: p.locator('[data-gate]'),
    rules: p.locator('[data-rules]'),
    open: (path = '/portrait/') => v.open(path),
    signIn: (email, from = '/portrait/') => v.signIn(email, from),
    another: () => reader(place),
    /** The same browser's other tab. */
    beside: () => reader(place, { context }),
    ready: (id = DOU) => t.card(id).el.waitFor(),
    async start(email = JIA, id = DOU) {
      await t.signIn(email)
      await t.ready(id)
    },
    says: (words, where) => where.getByText(words).first().waitFor({ timeout: 15_000 }),
    /** One student's card. */
    card(id = DOU) {
      const el = p.locator(`[data-student="${id}"]`)
      const c = {
        el,
        preview: el.locator('.preview'),
        submit: el.locator('[data-submit]'),
        cancel: el.locator('[data-cancel]'),
        agree: el.locator('input[type="checkbox"]'),
        outcome: el.locator('.outcome'),
        standing: (badge) => el.locator('.standing', { hasText: badge }),
        thumb: el.locator('img.thumb'),
        says: (words, ms = 15_000) => c.outcome.getByText(words).first().waitFor({ timeout: ms }),
        badges: async () => (await el.locator('.standing .ui-badge').allTextContents()).map((b) => b.trim()),
        pick: (buffer, name = 'a.png') => el.locator('input[type="file"]').setInputFiles({ name, mimeType: 'application/octet-stream', buffer }),
        async choose(buffer, name) {
          await c.pick(buffer, name)
          await c.submit.waitFor()
        },
        /** Chosen, agreed to and sent. */
        async send(buffer, name) {
          await c.choose(buffer, name)
          await c.agree.check()
          await c.submit.click()
        },
        /** Sent, and no answer: the school has it (`cut-after`), or not (`cut`). */
        async lose(buffer, how = 'cut-after') {
          await set(`fault=submit:${how}`)
          await c.send(buffer)
          await c.says(LOST)
          await set('fault=none')
        },
        /** Something is said on the card with these words, and none of the others. */
        async saysNot(words, not) {
          await c.says(words)
          const said = await c.outcome.innerText()
          assert(!not.test(said), said)
        },
        async handIn(buffer, name) {
          await c.send(buffer, name)
          await c.says(RECEIVED)
          await c.standing('等审核').waitFor()
        },
        async takeBack(label) {
          await el.getByRole('button', { name: new RegExp(`^${label} `) }).click()
          await el.getByRole('button', { name: `确定${label}` }).click()
        },
      }
      return c
    },
    /** A message said aloud and seen, on a card or off it, naming the student when the card is gone. */
    async told(words, id) {
      const said = p.locator('[role="status"]').filter({ hasText: words }).filter({ visible: true })
      await said.first().waitFor({ timeout: 15_000 })
      assert.equal(await said.count(), 1, `once: ${words}`)
      const seen = await said.innerText()
      if (id) assert.equal(seen.split(NAMES[id]).length, 2, `${NAMES[id]} once: ${seen}`)
      assert(await said.evaluate((e) => ((r) => r.top >= 0 && r.top < innerHeight)(e.getBoundingClientRect())), `in view: ${seen}`)
      return said
    },
    /** The same, and the focus is there. */
    async toldHere(words, id) {
      const said = await t.told(words, id)
      assert(await said.evaluate((e) => e === document.activeElement), `the focus is on: ${words}`)
      return said
    },
    /** The line to the school, so many bytes a second; -1 for as fast as it goes. */
    async line(uploadThroughput) {
      line ??= await context.newCDPSession(page)
      await line.send('Network.enable')
      await line.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput })
    },
    /** The sign-in run out: these words, none of those, and nothing of the parent's left. */
    async expired(has, not) {
      await t.says('登录已经过期', t.gate)
      const said = await t.gate.innerText()
      for (const words of has) assert(said.includes(words), `${words}: ${said}`)
      assert(!not.test(said), said)
      await t.nothingLeft()
    },
    /** Out in another tab, and another parent in there if given. */
    async outBeside(email) {
      const other = await t.beside()
      await other.open('/login/')
      await other.page.locator('[data-step="done"] [data-sign-out]').click()
      await other.page.getByText('已经退出。').waitFor()
      if (email) {
        await other.signIn(email, '')
        await other.page.locator('[data-step="done"]').waitFor()
      }
      await other.page.close()
    },
    /**
     * The next two readings of how the pictures stand: the first waits, before the school has said anything, until let on
     * (`go`); the second finds the sign-in run out. `asked`: the first has begun.
     */
    async twoReadings() {
      const [asked, on] = [Promise.withResolvers(), Promise.withResolvers()]
      let first = true
      await page.route('**/v1/parent/portraits', async (route) => {
        if (first) {
          first = false
          asked.resolve()
          await on.promise
        } else await set('fault=list:expired&times=1')
        await route.continue()
      })
      return { asked: asked.promise, go: on.resolve }
    },
    /** `act` done, and its request answered, or broken off, as far as the page is concerned. */
    async answered(method, act) {
      const mine = (r) => r.method() === method && r.url().includes('/v1/parent/')
      const over = Promise.race([page.waitForEvent('requestfinished', mine), page.waitForEvent('requestfailed', mine)])
      await act()
      await over
      await page.waitForTimeout(100)
    },
    pictures: async (is) => (await set()).pictures.filter((x) => !is || x.is === is),
    held: () => until(async () => (await set()).held, 'nothing was held'),
    /** One handed in from elsewhere by the parent signed in here; the school's status, and its answer. */
    send: (id, buffer, { key = crypto.randomUUID(), agreed = 'true' } = {}) =>
      page.evaluate(
        async ([url, file]) => {
          const r = await fetch(url, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/octet-stream' }, body: Uint8Array.from(atob(file), (c) => c.charCodeAt(0)) })
          return [r.status, await r.json()]
        },
        [`${SCHOOL}/v1/parent/students/${id}/portraits?key=${key}${agreed ? `&agreed=${agreed}` : ''}`, buffer.toString('base64')],
      ),
    /** Nothing of the first parent's in the page: no picture, name or number. */
    nothingLeft: async () => assert.deepEqual(await page.evaluate(left), [0]),
    async shot(name) {
      await page.screenshot({ path: `${shots}${name}.png`, fullPage: true })
    },
  }
  return t
}

/** In the page: how many pictures there are, and which names and numbers of the first parent's students. */
const left = () => {
  const at = document.querySelector('[data-portrait]')
  return [at.querySelectorAll('img, canvas').length, ...['豆豆', '小鱼', '0012', '0037'].filter((w) => at.outerHTML.includes(w))]
}

/** The middle of each quarter of the figure on something drawn, found by its own edges: how it is turned and cut. */
const quarters = (locator) =>
  locator.evaluate(async (e) => {
    let from = e
    if (e.tagName === 'IMG') {
      await e.decode()
      from = Object.assign(document.createElement('canvas'), { width: e.naturalWidth, height: e.naturalHeight })
      from.getContext('2d').drawImage(e, 0, 0)
    }
    const { width: w, height: h } = from
    const { data } = from.getContext('2d').getImageData(0, 0, w, h)
    let [left, top, right, bottom] = [w, h, -1, -1]
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] >= 128) [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x), Math.max(bottom, y)]
    const at = (x, y) => [...data.slice((Math.round(y) * w + Math.round(x)) * 4, (Math.round(y) * w + Math.round(x)) * 4 + 3)]
    const [fw, fh] = [right - left + 1, bottom - top + 1]
    const colours = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]].map(([x, y]) => at(left + fw * x, top + fh * y))
    return { ratio: fw / fh, colours, margin: [left, top, w - 1 - right, h - 1 - bottom] }
  })
function alike(a, b, what) {
  assert(Math.abs(a.ratio - b.ratio) < 0.02, `${what}: ${a.ratio} and ${b.ratio}`)
  a.colours.forEach((c, i) => c.forEach((v, j) => assert(Math.abs(v - b.colours[i][j]) < 25, `${what}, quarter ${i}: ${c} and ${b.colours[i]}`)))
}

/* --- What is checked. --- */

const scenarios = {
  async 'A01 signed out, then back here signed in'(t) {
    await t.open()
    await t.says('家长可以在这里给学生交一张形象图', t.gate)
    assert.equal(await t.p.locator('input').count(), 0, 'nothing to choose a picture with')
    await t.shot('signed-out')
    await t.gate.getByRole('link', { name: '家长登录' }).click()
    await t.page.waitForURL('**/login/**')
    await t.start()
  },

  async 'A02 C04 H02 the ways in, open and closed, at each width'(t) {
    const ways = t.page.locator('[data-account-portrait]')
    const wide = t.page.locator('.wide-account')
    const cardHas = async (yes) => {
      await wide.locator('summary').click()
      await wide.locator('[data-account-replays]').waitFor()
      const way = wide.locator('[data-account-portrait]')
      if (yes) await way.waitFor()
      else {
        await t.page.waitForTimeout(300)
        assert(await way.isHidden())
      }
    }
    await t.open('/')
    await wide.locator('[data-account-out]').waitFor()
    for (const w of await ways.all()) assert(await w.isHidden(), 'no way in when nobody is signed in')
    // Right after signing in, without a reload: the sign-in's own answer says nothing of the pictures.
    await t.signIn(JIA, '')
    await cardHas(true)
    await t.shot('card')
    await wide.locator('[data-account-portrait]').click()
    await t.ready()
    await t.page.setViewportSize({ width: 390, height: 844 })
    await t.open('/')
    await t.page.locator('summary', { hasText: '菜单' }).click()
    await t.page.locator('.line-account').scrollIntoViewIfNeeded()
    await t.page.locator('.line-account [data-account-portrait]').waitFor()
    await t.page.screenshot({ path: `${shots}menu-390.png` })
    await t.page.locator('.line-account [data-account-portrait]').click()
    await t.ready()
    await t.page.setViewportSize({ width: 1280, height: 900 })
    // Closed, with nothing of theirs: no way in, and the page says it is closed.
    await t.set('school=closed')
    await t.open('/')
    await cardHas(false)
    await t.open()
    await t.says('现在没有开放交形象图', t.gate)
    assert.equal(await t.p.locator('input').count(), 0)
    await t.shot('closed')
    // Closed, with one waiting: in, and only to take it back.
    await t.set('school=open')
    await t.open()
    await t.ready()
    await t.card().handIn(await good())
    await t.set('school=closed')
    await t.open('/')
    await cardHas(true)
    await wide.locator('[data-account-portrait]').click()
    await t.ready()
    await t.says('可以撤回待审图', t.p.locator('[data-closed]'))
    assert.equal((await wide.locator('[data-account-portrait]').textContent()).trim(), '管理形象图')
    assert(await t.card().el.getByRole('button', { name: /选图片/ }).isHidden())
    assert(await t.rules.isHidden())
    await t.shot('closed-kept')
    assert.deepEqual(await t.send(DOU, await good(5)).then(([s, b]) => [s, b.error.code]), [409, 'portrait_closed'])
    await t.card().takeBack('撤回')
    await t.card().says('已经撤回')
    await t.card().standing('已撤销').waitFor()
    assert.equal((await t.pictures('waiting')).length, 0)
    await t.says('没有可撤回或撤下的图', t.p.locator('[data-closed]'))
    await t.page.reload()
    await t.card().standing('已撤销').waitFor()
    await t.says('没有可撤回或撤下的图', t.p.locator('[data-closed]'))
    await t.signOut()
    await t.signedOut()
    for (const w of await ways.all()) assert(await w.isHidden())
  },

  async 'A03 every state, several at once'(t) {
    await t.set(`anonymous=${YU}`)
    await t.start()
    const [dou, yu] = [t.card(DOU), t.card(YU)]
    assert.match(await dou.el.locator('h2').innerText(), /豆豆\s*#0012/)
    assert.deepEqual(await dou.badges(), ['暂无图片'])
    assert.deepEqual(await yu.badges(), ['暂无图片', '匿名，所以不展示'])
    const again = async () => {
      await t.page.reload()
      await t.ready()
      return dou.badges()
    }
    await dou.handIn(await good(1))
    assert.deepEqual(await dou.badges(), ['等审核'])
    await t.set('approve=1')
    assert.deepEqual(await again(), ['展示中'])
    await dou.handIn(await good(2))
    assert.deepEqual(await dou.badges(), ['展示中', '等审核'])
    await dou.thumb.nth(1).evaluate((i) => i.decode())
    await t.shot('shown-and-waiting')
    // The new one refused, the old one still shown; then the old one taken down too: both, with both reasons.
    await t.set(`reject=2&reason=not_cut_out&note=${encodeURIComponent('左手边还有一块<b>白</b>边。')}`)
    assert.deepEqual(await again(), ['展示中', '没通过'])
    await dou.standing('没通过').getByText('原因：没有剪好').waitFor()
    await t.set(`remove=1&reason=other&note=${encodeURIComponent('有人说这张是它的。')}`)
    assert.deepEqual((await again()).toSorted(), ['已被学校取下', '没通过'].toSorted())
    await dou.standing('没通过').getByText('学校的说明：左手边还有一块<b>白</b>边。').waitFor()
    await dou.standing('已被学校取下').getByText('原因：其他').waitFor()
    await dou.standing('已被学校取下').getByText('学校的说明：有人说这张是它的。').waitFor()
    await t.shot('refused-and-removed')
    // There until the next one is handed in.
    await dou.handIn(await good(3))
    assert.deepEqual(await dou.badges(), ['等审核'])
    await t.set('approve=3')
    await again()
    await dou.takeBack('撤下')
    await dou.says('已经撤下')
    assert.deepEqual(await dou.badges(), ['已撤销'])
    // Anonymous: handed in and looked at as any other, and not shown.
    await yu.handIn(await good(4))
    await t.set('approve=4')
    await again()
    assert.deepEqual(await yu.badges(), ['已通过', '匿名，所以不展示'])
    assert(!(await yu.el.innerText()).includes('正在学校首页'))
    await t.shot('anonymous')
  },

  async 'A04 no students, and one that left'(t) {
    await t.signIn(BING)
    await t.says('没有在校学生，所以不能交图', t.gate)
    await t.shot('no-students')
    await t.signOut()
    await t.says('家长可以在这里', t.gate)
    await t.start()
    // Gone while a picture was being chosen.
    await t.card().choose(await good())
    await t.card().agree.check()
    await t.set(`gone=${DOU}`)
    await t.card().submit.click()
    await t.card().el.waitFor({ state: 'detached' })
    await t.toldHere('这名学生现在不能交图，这张图没有交上', DOU)
    await t.card(YU).el.waitFor()
    assert.equal((await t.pictures()).length, 0)
  },

  async 'J1 waiting to be put in a class'(t) {
    await t.start()
    await t.card(DOU).handIn(await good(1))
    await t.card(YU).handIn(await good(2))
    await t.set('approve=2')
    await t.set(`unassigned=${DOU},${YU}`)
    await t.open()
    await t.ready()
    for (const [id, badge, label] of [[DOU, '等审核', '撤回'], [YU, '已通过', '撤下']]) {
      const c = t.card(id)
      assert.deepEqual(await c.badges(), [badge, '正在等分班，暂时不展示'])
      await c.thumb.evaluate((i) => i.decode())
      assert(await c.el.getByRole('button', { name: /选图片/ }).isHidden())
      if (id === DOU) await t.shot('unassigned')
      assert.equal((await t.send(id, await good(9)))[1].error.code, 'portrait_student')
      await c.takeBack(label)
      await c.el.waitFor({ state: 'detached' })
      // The first with the other one still there, the second as the last.
      await t.toldHere(`已经${label}`, id)
      await t.shot(id === DOU ? 'taken-back-and-gone' : 'taken-down-and-none')
    }
    await t.says('没有在校学生', t.gate)
    await t.set('unassigned=')
    await t.open()
    await t.ready()
  },

  async 'B01 what a picture has to be, before one can be chosen'(t) {
    await t.start()
    const words = await t.rules.innerText()
    for (const w of ['审核通过且符合展示条件的图可以公开在学校首页，谁都能看', '不收真人照片', 'PNG 或 WebP', '静态', '不超过 5 MB', '不超过 4096 像素', '不少于 400 像素', '不超过高度的 1.2 倍', '四个角都完全透明', '不少于全图的 10%']) assert(words.includes(w), w)
    const [rules, picker] = [await t.rules.boundingBox(), await t.card().el.getByRole('button', { name: /选图片/ }).boundingBox()]
    assert(rules.y + rules.height < picker.y)
    await t.shot('first')
  },

  async 'B02 B08 H06 a PNG and a WebP'(t) {
    await t.start()
    await t.card(DOU).handIn(await good(), '我的图.PNG')
    await t.shot('received')
    await t.card(YU).handIn(await goodWebp())
    assert.equal((await t.pictures('waiting')).length, 2)
    await t.card(DOU).el.getByText('今天还能交 4 次').waitFor()
    await t.card(DOU).thumb.evaluate((i) => i.decode())
    assert.deepEqual([...t.hosts].sort(), [new URL(ORIGIN).host, `localhost:${BUILT_FOR}`].sort(), 'only the site and the school')
  },

  async 'B03 B05 every picture that will not do, as sharp says'(t) {
    await t.start()
    const c = t.card()
    for (const [name, file, buffer, reason] of await bad()) {
      await c.pick(buffer, file)
      await c.says(WORDS[reason]).catch(async () => assert.fail(`${name}: ${await c.outcome.innerText()}`))
      assert.equal(await c.submit.count(), 0, name)
      const seen = await inspect(buffer)
      if (reason !== 'size') assert.equal(seen.reason, reason, name)
      // Past the page: the school says the same.
      const [status, body] = await t.send(DOU, buffer)
      assert.deepEqual([status, body.error.reason], reason === 'size' ? [413, undefined] : [422, reason], name)
    }
    await t.shot('refused-here')
    assert.equal((await t.pictures()).length, 0)
    assert.equal(t.posts.length, (await bad()).length, 'the page itself sent none')
  },

  async 'B04 every picture just good enough, as sharp says'(t) {
    const all = await edge()
    for (const [i, [name, file, buffer]] of all.entries()) {
      if (i === 0) await t.start()
      const seen = await inspect(buffer)
      assert.equal(seen.reason, undefined, name)
      await t.card().send(buffer, file)
      await until(async () => (await t.pictures()).length === i + 1, name)
      await t.card().says(RECEIVED)
    }
    assert.equal((await t.pictures('waiting')).length, 1)
  },

  async 'B06 J5 J6 the preview: cut and turned as the group photo and the browser have it'(t) {
    await t.start()
    const c = t.card()
    // The originals as the browser opens them, in a tab of their own.
    const beside = await t.context.newPage()
    const all = await turned()
    const originals = []
    for (const [, file, buffer] of all) {
      await beside.setContent(`<img src="data:image/${file.slice(2)};base64,${buffer.toString('base64')}">`)
      originals.push(await quarters(beside.locator('img')))
    }
    await beside.close()
    for (const [i, [name, file, buffer]] of all.entries()) {
      if (i % 5 === 0) await t.set('later=' + (i / 5) * 24)
      await c.choose(buffer, file)
      const [day, night] = [await quarters(c.preview.locator('.day canvas')), await quarters(c.preview.locator('.night canvas'))]
      alike(day, originals[i], `${name}, the original`)
      alike(day, night, name)
      if (name !== 'a faint glow') assert(Math.max(...day.margin) <= 1, `${name}: no margin`)
      if (name === 'PNG turned (6)') await t.shot('turned')
      await c.agree.check()
      await c.submit.click()
      await c.says(RECEIVED)
      const thumb = c.standing('等审核').locator('img')
      // As the school keeps it.
      alike(day, await quarters(thumb), `${name}, the school's`)
      // The same cut to the pixel: as wide for its height, which a glow left on would change.
      const [canvas, kept] = [await thumbSize(thumb), await inspect(buffer)]
      assert(Math.abs(canvas - kept.ratio) < 0.01, `${name}: ${canvas} and ${kept.ratio}`)
    }
  },

  async 'B06 chosen again, or not at all'(t) {
    await t.start()
    const c = t.card()
    await c.choose(await good())
    assert.match(await c.preview.locator('.named').innerText(), /合照里显示的名字：\s*豆豆\s*#0012/)
    await t.shot('preview')
    assert.notEqual(...(await c.preview.locator('.ground').evaluateAll((g) => g.map((e) => getComputedStyle(e).backgroundColor))))
    assert(await c.el.getByRole('button', { name: /重新选图/ }).isVisible())
    await c.agree.check()
    await c.choose(await goodWebp(3))
    await c.preview.locator('canvas').first().waitFor()
    assert(!(await c.agree.isChecked()), 'agreed to for another picture')
    await c.cancel.click()
    await c.says('已经取消，这张图没有交')
    assert.equal(await c.preview.locator('canvas').count(), 0)
    // One that will not do takes the one before it away.
    await c.choose(await good())
    await c.pick(Buffer.from('not a picture at all'))
    await c.says(WORDS.format)
    assert.equal(await c.submit.count(), 0)
    assert.equal(t.posts.length, 0)
  },

  async 'B07 only once agreed to'(t) {
    await t.start()
    const c = t.card()
    await c.choose(await good())
    assert(!(await c.agree.isChecked()))
    for (const w of ['有权使用这张图', '不是真人照片', '公开展示']) assert((await c.preview.innerText()).includes(w))
    await c.submit.click()
    await c.preview.getByText('勾选以后才能提交').waitFor()
    assert(await c.agree.evaluate((e) => e === document.activeElement))
    await t.shot('not-agreed')
    assert.equal(t.posts.length, 0)
    for (const agreed of ['', 'false']) assert.equal((await t.send(DOU, await good(), { agreed }))[1].error.code, 'portrait_agree')
    assert.equal((await t.pictures()).length, 0)
  },

  async 'B09 pressed five times'(t) {
    await t.start()
    const c = t.card()
    await c.choose(await good())
    await c.agree.check()
    await c.submit.evaluate((b) => [1, 2, 3, 4, 5].forEach(() => b.click()))
    await c.says(RECEIVED)
    assert.equal(t.posts.length, 1)
    assert.equal((await t.pictures()).length, 1)
    await c.el.getByText('今天还能交 4 次').waitFor()
  },

  async 'B10 B11 the fifth of a day, its answer lost, and the sixth'(t) {
    await t.start()
    const c = t.card()
    for (let i = 0; i < 4; i++) assert.equal((await t.send(DOU, await good(i)))[0], 201)
    // Taken back or refused, it still counts; one that will not do does not.
    await t.set('reject=4')
    assert.equal((await t.send(DOU, (await bad())[0][2]))[0], 422)
    await t.open()
    await t.ready()
    await c.el.getByText('今天还能交 1 次').waitFor()
    await t.set('fault=submit:cut-after&times=1')
    await c.send(await good(5))
    await c.says('没有收到学校的答复')
    assert.equal((await t.pictures()).length, 5)
    await c.submit.click()
    await c.says(RECEIVED)
    await c.el.getByText('今天的次数已经用完').waitFor()
    await c.send(await good(6))
    await c.says('今天已经交了 5 次，这张图没有交上，请明天再来')
    assert.equal((await t.pictures()).length, 5)
    assert(await c.submit.isVisible(), 'the picture is still there')
    await t.card(YU).handIn(await good(7))
    await t.set('later=24')
    await t.open()
    await t.ready()
    await c.handIn(await good(6))
  },

  async 'B11 J2 no answer once all is sent: within 30 seconds, and then the same one'(t) {
    await t.start()
    const c = t.card()
    await t.set('fault=submit:lost&times=1')
    const took = await timed(async () => {
      await c.send(await good())
      await c.says('已经传完，学校正在检查')
      await t.shot('sent')
      await c.says('没有收到学校的答复', 32_000)
    })
    assert(took < 30_000, `${took} ms`)
    assert(!(await c.outcome.innerText()).includes('学校已经收到'))
    await t.shot('no-answer')
    await c.submit.click()
    await c.says(RECEIVED)
    assert.equal(new Set(t.posts).size, 1, 'the same key')
    assert.equal((await t.pictures()).length, 1)
    await c.el.getByText('今天还能交 4 次').waitFor()
  },

  async 'B11 J2 cut off halfway'(t) {
    await t.start()
    const c = t.card()
    // The school takes no more of it, as when the line goes dead.
    await t.set('fault=submit:stall&times=1')
    const big = (await edge())[0][2]
    const took = await timed(async () => {
      await c.send(big)
      await c.says('没有收到学校的答复', 32_000)
    })
    assert(took >= 9000 && took < 30_000, `${took} ms`)
    assert.equal((await t.pictures()).length, 0)
    // The line broken while it is on its way, however often the browser tries.
    const line = await t.context.newCDPSession(t.page)
    await line.send('Network.enable')
    await line.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: 1_500_000 })
    await t.set('fault=submit:cut-halfway')
    await c.submit.click()
    await c.preview.locator('.ui-progress__percent', { hasText: /^[1-9]\d?%$/ }).waitFor()
    await t.shot('sending')
    await c.says('没有收到学校的答复', 32_000)
    await t.set('fault=none')
    assert.equal((await t.pictures()).length, 0)
    await c.submit.click()
    await c.says(RECEIVED)
    assert.equal((await t.pictures()).length, 1)
    assert.equal(new Set(t.posts).size, 1)
  },

  async 'B11 J4 the answer lost, and the same file chosen again under another name'(t) {
    await t.start()
    const c = t.card()
    await t.set('fault=submit:cut-after&times=1')
    await c.send(await good())
    await c.says('没有收到学校的答复')
    // Another picture in between changes nothing: the last one tried is the one remembered.
    await c.choose(await good(3))
    await c.send(await good(), '另一个名字.png')
    await c.says(RECEIVED)
    assert.equal(t.posts.length, 2)
    assert.equal(new Set(t.posts).size, 1, 'the same key for the same content')
    assert.equal((await t.pictures()).length, 1)
    // Another one after a lost answer: a new key, in place of the first.
    await t.set('fault=submit:cut-after&times=1')
    await c.send(await good(1))
    await c.says('没有收到学校的答复')
    await c.send(await good(2))
    await c.says(RECEIVED)
    assert.equal(new Set(t.posts).size, 3)
    assert.equal((await t.pictures('waiting')).length, 1)
  },

  async 'B11 J4 the answer lost, and looked at by the school before the next try'(t) {
    await t.start()
    const c = t.card()
    for (const [i, [act, says, badge]] of [
      ['approve', '而且已经通过审核，不用再交。现在正在展示', '展示中'],
      ['reject', '审核没有通过。原因：真人照片', '没通过'],
    ].entries()) {
      await t.set('fault=submit:cut-after&times=1')
      await c.send(await good(i))
      await c.says('没有收到学校的答复')
      await t.set(`${act}=${i + 1}&reason=real_person`)
      await c.submit.click()
      await c.says(says)
      await c.says('学校已经收到这张图')
      await c.standing(badge).waitFor()
      assert.equal((await t.pictures()).length, i + 1)
      assert.equal((await t.pictures('waiting')).length, 0)
      await c.el.getByText(`今天还能交 ${4 - i} 次`).waitFor()
    }
    await t.shot('looked-at-meanwhile')
    // Closed in between, too: received all the same, and not shown.
    await t.set('fault=submit:cut-after&times=1')
    await c.send(await good(2))
    await c.says('没有收到学校的答复')
    await t.set('approve=3&school=closed')
    await c.submit.click()
    await c.says('已经通过审核，不用再交。大合照现在没有开放，所以没有展示')
  },

  async 'J4 the same as one waiting, and as one passed'(t) {
    await t.start()
    const c = t.card()
    const [a, b] = [await good(1), await good(2)]
    await c.handIn(a)
    // Read anew: nothing of the first try is remembered.
    await t.open()
    await t.ready()
    await c.handIn(a, 'b.png')
    assert.equal((await t.pictures()).length, 1)
    await c.el.getByText('今天还能交 4 次').waitFor()
    await t.set('approve=1')
    await t.open()
    await t.ready()
    await c.send(a)
    await c.says('已经通过审核，不用再交。现在正在展示')
    await t.set(`anonymous=${DOU}`)
    await c.send(a)
    await c.says('已经通过审核，不用再交。学生设了匿名，所以现在没有展示')
    assert(!(await c.outcome.innerText()).includes('正在展示'))
    await t.shot('passed-anonymous')
    assert.equal((await t.pictures()).length, 1)
    await c.el.getByText('今天还能交 4 次').waitFor()
    // With another one waiting, it is a new one, in its place.
    await c.handIn(b)
    await c.handIn(a)
    assert.equal((await t.pictures()).length, 3)
    assert.deepEqual((await t.pictures('waiting')).map((p) => p.id), [3])
    await c.el.getByText('今天还能交 2 次').waitFor()
  },

  async 'J4 J13 on show, it says that with few there is no group photo, on the card and of the same one again'(t) {
    await t.start()
    const c = t.card()
    const few = '不足 6 位同学时，首页暂时没有合照。'
    const again = async () => {
      await t.open()
      await t.ready()
    }
    const [a, words] = [await good(1), () => c.el.innerText()]
    await c.handIn(a)
    assert(!(await words()).includes(few), 'waiting')
    await t.set('approve=1')
    await again()
    assert.deepEqual(await c.badges(), ['展示中'])
    assert((await c.standing('展示中').innerText()).includes(`正在学校首页的大合照里展示。${few}`))
    await c.send(a)
    await c.says(`不用再交。现在正在展示。${few}`)
    for (const width of [320, 390]) {
      await t.page.setViewportSize({ width, height: 900 })
      assert.deepEqual(await wrongLayout(t.page, '[data-portrait]'), [], String(width))
      for (const part of [c.outcome, c.standing('展示中')]) {
        await part.getByText(few).scrollIntoViewIfNeeded()
        // Every line of it inside the window, and none under the edge of what holds it.
        const cut = await part.getByText(few).evaluate((e) => {
          const range = document.createRange()
          range.selectNodeContents(e)
          const [card, lines] = [e.closest('.outcome, .standing').getBoundingClientRect(), [...range.getClientRects()]]
          return !lines.length || lines.some((r) => r.left < 0 || r.right > innerWidth || r.right > card.right + 0.5 || r.bottom > card.bottom + 0.5)
        })
        assert(!cut, `cut at ${width}`)
      }
      await t.shot(`few-${width}`)
    }
    // Not on show: as before, in both places.
    for (const [query, badge, said] of [
      [`anonymous=${DOU}`, '匿名，所以不展示', '学生设了匿名，所以现在没有展示。'],
      ['anonymous=&school=closed', '已通过', null],
      [`school=open&unassigned=${DOU}`, '正在等分班，暂时不展示', null],
    ]) {
      await t.set(query)
      await again()
      assert((await c.badges()).includes(badge), badge)
      assert(!(await words()).includes('不足 6 位'), badge)
      // Only the anonymous one can still hand in here; the other two are in the unit tests and in B11.
      if (!said) continue
      await c.send(a)
      await c.says(said)
      assert(!(await words()).includes('不足 6 位'), badge)
    }
  },

  async 'J4 taken back, and the same one handed in again: one waiting'(t) {
    await t.start()
    const c = t.card()
    const a = await good()
    await c.handIn(a)
    await c.takeBack('撤回')
    await c.says('已经撤回')
    assert.equal((await t.pictures('waiting')).length, 0)
    await c.handIn(a)
    assert.equal((await t.pictures('waiting')).length, 1)
    assert.equal(new Set(t.posts).size, 2)
    // The answer lost, taken back in another tab, and tried again here: the school had it, and has it no more.
    await t.set('approve=2')
    await t.set('fault=submit:cut-after&times=1')
    await c.send(await good(1))
    await c.says('没有收到学校的答复')
    const other = await t.beside()
    await other.open()
    await other.ready()
    await other.card().takeBack('撤回')
    await other.card().says('已经撤回')
    await other.page.close()
    await c.submit.click()
    await c.says('所以现在没有在等审核。还想交这一张，请再点一次')
    assert.equal((await t.pictures('waiting')).length, 0)
    await t.shot('gone-meanwhile')
    await c.submit.click()
    await c.says(RECEIVED)
    assert.equal((await t.pictures('waiting')).length, 1)
    // The answer lost, and taken back on this very page.
    await t.set('later=24')
    await t.set('fault=submit:cut-after&times=1')
    await c.send(await good(2))
    await c.says('没有收到学校的答复')
    await t.open()
    await t.ready()
    await c.choose(await good(2))
    await c.takeBack('撤回')
    await c.says('已经撤回')
    await c.agree.check()
    await c.submit.click()
    await c.says(RECEIVED)
    assert.equal((await t.pictures('waiting')).length, 1)
  },

  async 'C1 the answer lost, another one refused, and the first refused by the school: not counted again'(t) {
    await t.start()
    const c = t.card()
    for (const [i, fault] of ['rate_limited', 'not_transparent'].entries()) {
      const a = await good(2 * i)
      await t.set('fault=submit:cut-after&times=1')
      await c.send(a)
      await c.says(LOST)
      await t.set(`fault=submit:${fault}&times=1`)
      await c.send(await good(2 * i + 1))
      await c.says(fault === 'rate_limited' ? '请求太频繁了' : WORDS.not_transparent)
      await t.set(`reject=${i + 1}&reason=real_person`)
      await c.send(a, '又选了一次.png')
      await c.says(REJECTED)
      assert.equal((await t.pictures()).length, i + 1, fault)
      assert.equal(t.posts.at(-1), t.posts.at(-3), 'its own key')
      assert.notEqual(t.posts.at(-1), t.posts.at(-2), 'the other had another')
      await c.el.getByText(`今天还能交 ${4 - i} 次`).waitFor()
    }
  },

  async 'C1 the fifth of the day, its answer lost, and another refused as the sixth'(t) {
    await t.start()
    const c = t.card()
    for (let i = 0; i < 4; i++) assert.equal((await t.send(DOU, await good(i)))[0], 201)
    await t.set('fault=submit:cut-after&times=1')
    await c.send(await good(5))
    await c.says(LOST)
    await c.send(await good(6))
    await c.says('今天已经交了 5 次')
    await t.set('reject=5&reason=other')
    await c.send(await good(5))
    await c.says(REJECTED)
    assert.equal((await t.pictures()).length, 5)
    await c.standing('没通过').waitFor()
  },

  async 'C1 the answer lost, and the one on show before it taken down'(t) {
    await t.start()
    const c = t.card()
    await c.handIn(await good(1))
    await t.set('approve=1')
    await t.open()
    await t.ready()
    await t.set('fault=submit:cut-after&times=1')
    await c.send(await good(2))
    await c.says(LOST)
    await c.takeBack('撤下')
    await c.says('已经撤下')
    await t.set('reject=2&reason=other')
    await c.submit.click()
    await c.says(REJECTED)
    assert.equal((await t.pictures()).length, 2)
    await c.el.getByText('今天还能交 3 次').waitFor()
  },

  async 'C1 the answer lost, and the one on show handed in again before it'(t) {
    await t.start()
    const c = t.card()
    await c.handIn(await good(1))
    await t.set('approve=1')
    await t.open()
    await t.ready()
    await t.set('fault=submit:cut-after&times=1')
    await c.send(await good(2))
    await c.says(LOST)
    await t.set('reject=2&reason=other')
    await c.send(await good(1))
    await c.says('已经通过审核，不用再交')
    await c.send(await good(2))
    await c.says(REJECTED)
    assert.equal((await t.pictures()).length, 2)
    await c.el.getByText('今天还能交 3 次').waitFor()
  },

  async 'C1 the answer lost, passed, and another received since: the first is a new one'(t) {
    await t.start()
    const c = t.card()
    await t.set('fault=submit:cut-after&times=1')
    await c.send(await good(1))
    await c.says(LOST)
    await t.set('approve=1')
    await c.handIn(await good(2))
    await c.handIn(await good(1))
    assert.deepEqual((await t.pictures()).map((p) => p.is), ['shown', 'replaced', 'waiting'])
    await c.el.getByText('今天还能交 2 次').waitFor()
  },

  async 'C1 the answer lost twice, then taken back: one more waiting'(t) {
    await t.start()
    const c = t.card()
    await t.card(YU).handIn(await good(7))
    await t.set('fault=submit:cut-after&times=1')
    await c.send(await good(1))
    await c.says(LOST)
    // The other student's card has the school read again: the picture is on the page before the second try.
    await t.card(YU).takeBack('撤回')
    await t.card(YU).says('已经撤回')
    await c.standing('等审核').waitFor()
    await t.set('fault=submit:cut-after&times=1')
    await c.submit.click()
    await until(() => t.posts.length === 3, 'not tried again')
    await c.says(LOST)
    await c.takeBack('撤回')
    await c.says('已经撤回')
    await c.agree.check()
    await c.submit.click()
    await c.says(RECEIVED)
    assert.equal(t.posts[1], t.posts[2], 'the same key twice')
    assert.notEqual(t.posts[3], t.posts[2], 'a new one once taken back')
    const kept = (await t.pictures()).filter((p) => p.studentId === DOU)
    assert.deepEqual(kept.map((p) => p.is), ['withdrawn', 'waiting'])
  },

  async 'C2 the only student cannot hand in any more, moved or left'(t) {
    for (const now of [`unassigned=${DOU}`, `gone=${DOU},${YU}`]) {
      await t.set(`reset=1`)
      await t.set(`gone=${YU}`)
      await t.start()
      await t.card().choose(await good())
      await t.card().agree.check()
      await t.set(now)
      await t.card().submit.click()
      await t.says('没有在校学生，所以不能交图', t.gate)
      await t.toldHere('这名学生现在不能交图，这张图没有交上', DOU)
      assert(await t.rules.isHidden())
      assert.equal(await t.p.locator('input').count(), 0)
      await t.shot('not-handed-in-and-none')
      for (const colorScheme of ['dark', 'light']) {
        await t.page.emulateMedia({ colorScheme })
        await t.page.setViewportSize({ width: colorScheme === 'dark' ? 320 : 1280, height: 900 })
        assert.deepEqual(await wrongLayout(t.page, '[data-portrait]'), [], colorScheme)
        assert.deepEqual(await lowContrast(t.page, '[data-portrait]'), [], colorScheme)
        if (colorScheme === 'dark') await t.shot('not-handed-in-320-dark')
      }
      assert.equal((await t.pictures()).length, 0)
      await t.signOut()
      await t.says('家长可以在这里', t.gate)
      await t.nothingLeft()
    }
  },

  async 'C2 moved while others are there, and back again'(t) {
    await t.start()
    const c = t.card()
    await t.card(YU).handIn(await good(2))
    await c.choose(await good(1))
    await c.agree.check()
    await t.set(`unassigned=${DOU}`)
    await c.submit.click()
    await t.toldHere('这名学生现在不能交图，这张图没有交上', DOU)
    await t.shot('not-handed-in')
    // Back in a class: the card is there again, and what was said of it is not.
    await t.set('unassigned=')
    await t.card(YU).takeBack('撤回')
    await t.card(YU).says('已经撤回')
    await c.el.waitFor()
    assert(!(await t.p.innerText()).includes('这名学生现在不能交图'))
    await c.handIn(await good(1))
  },

  async 'C2 one chosen, and gone with what another student did'(t) {
    await t.start()
    await t.card(YU).handIn(await good(2))
    await t.card(DOU).choose(await good(1))
    await t.set(`gone=${DOU}`)
    await t.card(YU).takeBack('撤回')
    await t.card(YU).says('已经撤回')
    await t.card(DOU).el.waitFor({ state: 'detached' })
    await t.told('选好的图没有交上', DOU)
    assert(await t.card(YU).outcome.evaluate((e) => e === document.activeElement), 'the focus is on what was done')
    await t.shot('chosen-and-gone')
    assert.equal((await t.pictures()).filter((p) => p.studentId === DOU).length, 0)
    // Handed in with no answer, and gone then: nobody knows that it was not received.
    const again = async () => {
      await t.set('gone=')
      await t.open()
      await t.ready()
      await t.card(YU).handIn(await good(2))
    }
    await again()
    await t.set('fault=submit:cut-after&times=1')
    await t.card(DOU).send(await good(1))
    await t.card(DOU).says(LOST)
    await t.set(`gone=${DOU}`)
    await t.card(YU).takeBack('撤回')
    await t.told(`上一次没有收到学校的答复，这张图${MAY}`, DOU)
    // Nothing begun: nothing to say, and what was said on the card goes with it.
    await again()
    await t.card(DOU).choose(await good(3))
    await t.card(DOU).cancel.click()
    await t.card(DOU).says('已经取消')
    await t.set(`gone=${DOU}`)
    await t.card(YU).takeBack('撤回')
    await t.card(DOU).el.waitFor({ state: 'detached' })
    await t.card(YU).says('已经撤回')
    assert(!(await t.p.innerHTML()).includes('0012'))
    assert(!(await t.p.innerText()).includes('已经取消'))
  },

  async 'C2 one chosen, and the last picture of the same student taken back'(t) {
    await t.start()
    const c = t.card()
    await c.handIn(await good(1))
    await c.choose(await good(2))
    await t.set(`unassigned=${DOU}`)
    await c.takeBack('撤回')
    await t.toldHere(/已经撤回.*选好的图没有交上/, DOU)
    assert.equal((await t.pictures('waiting')).length, 0)
    // The card gone with what another student did, before the answer to taking it back.
    await t.set('unassigned=')
    await t.open()
    await t.ready()
    await t.card(YU).handIn(await good(7))
    await c.handIn(await good(5))
    await c.choose(await good(6))
    await t.set(`gone=${DOU}&fault=delete:held&times=1`)
    await c.takeBack('撤回')
    await t.held()
    await t.card(YU).takeBack('撤回')
    await t.told('这名学生现在不能交图。选好的图没有交上', DOU)
    await t.set('release=1')
    await t.told(/已经撤回.*选好的图没有交上/, DOU)
    await t.set('gone=')
    // The next one on its way already, and the student gone by the time the last is taken back.
    await t.set('unassigned=')
    await t.open()
    await t.ready()
    await c.handIn(await good(3))
    await t.set('fault=submit:held&times=1')
    await c.send(await good(4))
    await t.held()
    await t.set(`gone=${DOU}`)
    await c.takeBack('撤回')
    await t.told(/没有撤掉别的图.*选好的图正在上传/, DOU)
    await t.set('release=1')
    await t.told('学校已经收到这张图', DOU)
  },

  async 'C2 one on its way, and gone with what another student did: as the school answers'(t) {
    const YES = '学校已经收到这张图'
    for (const [fault, now, says, not] of [
      // Taken by the school before the student left; answered after.
      ['held', `gone=${DOU}`, YES, /没有交上/],
      // Read to the end only once the student had left.
      ['', `gone=${DOU}`, '这名学生现在不能交图，这张图没有交上', /已经收到/],
      ['rate_limited', `gone=${DOU}`, '请求太频繁了，这张图还没有交上', /已经收到|图还在这一页/],
      ['cut-after', `gone=${DOU}`, LOST, /已经收到|图还在这一页|再点一次/],
    ]) {
      await t.set('reset=1')
      await t.start()
      await t.card(YU).handIn(await good(2))
      const line = await t.context.newCDPSession(t.page)
      const speed = (uploadThroughput) => line.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput })
      await line.send('Network.enable')
      const big = (await edge())[0][2]
      if (fault !== 'held') await speed(big.length / 12)
      if (fault) await t.set(`fault=submit:${fault}&times=1`)
      await t.card(DOU).send(fault === 'held' ? await good(1) : big)
      if (fault === 'held') await t.held()
      else await until(async () => (await t.set()).sending === 1, 'not on its way')
      await t.set(now)
      await t.card(YU).takeBack('撤回')
      await t.card(YU).says('已经撤回')
      await t.card(DOU).el.waitFor({ state: 'detached' })
      await t.told(/正在上传|正在检查/, DOU)
      if (fault === 'held') await t.set('release=1')
      else await speed(-1)
      const said = await (await t.told(says, DOU)).innerText()
      assert(!not.test(said), said)
      assert.equal((await t.pictures()).filter((p) => p.studentId === DOU).length, says === YES ? 1 : 0)
      if (fault === 'held') await t.shot('received-and-gone')
      await t.signOut()
      await t.says('家长可以在这里', t.gate)
      await t.nothingLeft()
    }
  },

  async 'C2 what was said of one who is gone goes with the parent'(t) {
    /** Something said of a student whose card is gone, the other one still there. */
    const said = async () => {
      await t.set('reset=1')
      await t.start()
      await t.card(YU).handIn(await good(2))
      await t.card(DOU).choose(await good(1))
      await t.card(DOU).agree.check()
      await t.set(`gone=${DOU}`)
      await t.card(DOU).submit.click()
      await t.told('这张图没有交上', DOU)
    }
    const nothing = async () => {
      await t.nothingLeft()
      assert(!(await t.p.innerText()).includes('没有交上'))
    }
    // The sign-in run out.
    await said()
    await t.set('fault=delete:expired&times=1')
    await t.card(YU).takeBack('撤回')
    await t.says('登录已经过期', t.gate)
    await nothing()
    // Signed out, and another parent in.
    await said()
    await t.signOut()
    await t.says('家长可以在这里', t.gate)
    await nothing()
    await t.start(YI, TUAN)
    await nothing()
    await t.signOut()
    await t.says('家长可以在这里', t.gate)
    // Another parent in another tab.
    await said()
    const other = await t.beside()
    await other.open('/login/')
    await other.page.locator('[data-step="done"] [data-sign-out]').click()
    await other.page.getByText('已经退出。').waitFor()
    await other.signIn(YI, '')
    await other.page.locator('[data-step="done"]').waitFor()
    await t.ready(TUAN)
    assert.equal((await t.pictures('waiting')).length, 1, 'no stale withdrawal')
    await nothing()
    await other.page.close()
    await t.signOut()
    await t.signedOut()
    // Left, and back.
    await said()
    await t.page.locator('header a[href="/wall/"], header a[href="/docs/notices/"]').first().evaluate((a) => a.click())
    await t.page.waitForURL((u) => !u.pathname.startsWith('/portrait'))
    await t.set('fault=list:held&times=1')
    await t.back()
    await nothing()
    await t.held()
    await t.set('release=1')
    await t.ready(YU)
    assert(!(await t.p.innerText()).includes('没有交上'))
    assert(!(await t.p.innerHTML()).includes('0012'))
  },

  async 'N1 taking back without an answer: what the school says became of it'(t) {
    await t.start()
    const c = t.card()
    const a = await good(1)
    // Looked at just then, and refused: not taken back, and not counted again. A lost answer first, so its key matters.
    await t.set('fault=submit:cut-after&times=1')
    await c.send(a)
    await c.says(LOST)
    await t.card(YU).handIn(await good(7))
    await c.standing('等审核').waitFor()
    await t.set('fault=delete:hang&times=1')
    await c.takeBack('撤回')
    await t.set('reject=1&reason=real_person')
    await notSaid(c.outcome, '已经撤回')
    await c.says('没有通过。原因：真人照片')
    await t.shot('refused-meanwhile')
    await c.submit.click()
    await c.says(REJECTED)
    assert.equal((await t.pictures()).filter((p) => p.studentId === DOU).length, 1)
    await c.el.getByText('今天还能交 4 次').waitFor()
    // Taken down by the school just then.
    await c.handIn(await good(2))
    await t.set('approve=3')
    await t.open()
    await t.ready()
    await t.set('fault=delete:hang&times=1')
    await c.takeBack('撤下')
    await t.set('remove=3&reason=infringement')
    await notSaid(c.outcome, '已经撤下')
    await c.says('已经被学校取下。原因：可能侵权')
    // Still there, and taken back after all.
    await c.handIn(await good(3))
    await t.set('fault=delete:hang&times=1')
    await c.takeBack('撤回')
    await c.says('这张图还在')
    await t.set('fault=delete:lost&times=1')
    await c.takeBack('撤回')
    await c.says('已经撤回')
    // Another in its place since: there no more, and nobody says it was taken back.
    await c.handIn(await good(4))
    await t.set('fault=delete:hang&times=1')
    await c.takeBack('撤回')
    assert.equal((await t.send(DOU, await good(5)))[0], 201)
    await notSaid(c.outcome, '已经撤回')
    await c.says('已经不在了')
  },

  async 'N1 taking back without an answer, and the student gone from the page'(t) {
    await t.start()
    const c = t.card()
    await c.handIn(await good(1))
    await t.set(`unassigned=${DOU}`)
    await t.set('fault=delete:hang&times=1')
    await c.takeBack('撤回')
    await t.set('reject=1&reason=other')
    const said = await t.toldHere('已经不在了', DOU)
    assert(!(await said.innerText()).includes('已经撤回'))
  },

  async 'C3 no answer, then cancelled: what the school has'(t) {
    await t.start()
    const c = t.card()
    for (const [how, fault, words] of [
      ['cut-after', 'none', /可能已经交上。上面等审核的可能就是它，不想交可以撤回/],
      ['cut-after', 'list:internal_error', /可能已经交上。现在的状态没有读到，过一会儿刷新这一页再看/],
      ['cut-after', 'list:rate_limited', /可能已经交上。现在的状态没有读到，过一会儿刷新这一页再看/],
      // Still on its way through the school, for all the page knows.
      ['cut', 'none', /可能已经交上。现在没有看到它，过一会儿刷新这一页再看/],
    ]) {
      await t.set('reset=1')
      await t.open()
      await t.ready()
      await c.lose(await good(1), how)
      await t.set(`fault=${fault}`)
      await c.cancel.click()
      // At no moment does it say the other thing.
      await c.saysNot(MAY, NOT)
      await c.saysNot(words, NOT)
      assert(await c.el.getByRole('button', { name: /选图片/ }).evaluate((e) => e === document.activeElement), 'the focus is on choosing another')
      if (how === 'cut' || fault !== 'none') continue
      assert.deepEqual(await c.badges(), ['等审核'])
      await c.el.getByText('今天还能交 4 次').waitFor()
      await t.shot('cancelled-and-waiting')
      await c.takeBack('撤回')
      await c.says('已经撤回')
    }
    await t.shot('cancelled-and-not-seen')
    // Looked at meanwhile.
    for (const [act, words] of [['approve', '上面已经通过的可能就是它，不想展示可以撤下'], ['reject', '上面写的审核结果可能就是它的']]) {
      await t.set('reset=1')
      await t.open()
      await t.ready()
      await c.lose(await good(1))
      await t.set(`${act}=1&reason=other`)
      await c.cancel.click()
      await c.saysNot(words, NOT)
    }
  },

  async 'C3 no answer, then refused in a way that tells nothing of the try before'(t) {
    await t.start()
    const c = t.card()
    for (const fault of ['rate_limited', 'portrait_busy', 'portrait_slow', 'invalid_request', 'forbidden_origin']) {
      await t.set('reset=1')
      await t.open()
      await t.ready()
      await c.lose(await good(1))
      const from = t.posts.length - 1
      await t.set(`fault=submit:${fault}`)
      await c.submit.click()
      await c.saysNot(`上一次没有收到学校的答复，这张图${MAY}`, NOT)
      if (fault === 'rate_limited') await t.shot('refused-after-no-answer')
      await t.set('fault=none')
      await c.submit.click()
      await c.says(RECEIVED)
      assert.equal(new Set(t.posts.slice(from)).size, 1, 'the same key')
      assert.equal((await t.pictures()).length, 1)
    }
  },

  async 'C3 no answer, and the student moved or left before the next try'(t) {
    await t.start()
    const c = t.card()
    await c.lose(await good(1))
    await t.set(`unassigned=${DOU}`)
    await c.submit.click()
    await c.saysNot(/这名学生现在不能交图。上一次没有收到学校的答复，这张图可能已经交上。上面等审核的可能就是它/, NOT)
    assert.deepEqual(await c.badges(), ['等审核', '正在等分班，暂时不展示'])
    await t.shot('moved-after-no-answer')
    // Off the page: tried again, or cancelled.
    for (const press of ['submit', 'cancel']) {
      await t.set('reset=1')
      await t.open()
      await t.ready()
      await c.lose(await good(1))
      await t.set(`gone=${DOU}`)
      await c[press].click()
      await c.el.waitFor({ state: 'detached' })
      const said = await (await t.toldHere(MAY, DOU)).innerText()
      assert(!NOT.test(said), said)
    }
    // Gone and back again with what another student did.
    await t.set('reset=1')
    await t.open()
    await t.ready()
    await t.card(YU).handIn(await good(2))
    await t.set('approve=1')
    await t.card(YU).handIn(await good(3))
    await c.lose(await good(1), 'cut')
    await t.set(`gone=${DOU}`)
    await t.card(YU).takeBack('撤回')
    await t.told(MAY, DOU)
    await t.set('gone=')
    await t.card(YU).takeBack('撤下')
    await c.el.waitFor()
    await c.saysNot('现在没有看到它', NOT)
  },

  async 'C3 no answer, then another one chosen and given up, or one that will not do'(t) {
    await t.start()
    const c = t.card()
    for (const other of ['cancelled', 'bad']) {
      await t.set('reset=1')
      await t.open()
      await t.ready()
      await c.lose(await good(1))
      if (other === 'bad') {
        await c.pick(Buffer.from('not a picture at all'))
        await c.says(WORDS.format)
      } else {
        await c.choose(await good(2))
        // Under the preview already.
        await c.says('上面等审核的可能就是它')
        await c.cancel.click()
        await c.says('已经取消，这张图没有交。之前交的图没有收到学校的答复，可能已经交上')
      }
      await c.standing('等审核').waitFor()
      assert.deepEqual(await c.badges(), ['等审核'])
      await c.says('上面等审核的可能就是它')
      await c.el.getByText('今天还能交 4 次').waitFor()
      await t.shot(`another-${other}`)
    }
  },

  async 'C3 no answer, or none yet, and the sign-in run out'(t) {
    for (const on of ['no answer', 'on its way', 'only chosen']) {
      await t.set('reset=1')
      await t.start()
      await t.card(YU).handIn(await good(2))
      if (on === 'no answer') await t.card().lose(await good(1))
      else if (on === 'only chosen') await t.card().choose(await good(1))
      else {
        await t.set('fault=submit:held&times=1')
        await t.card().send(await good(1))
        await t.held()
      }
      await t.set('fault=delete:expired&times=1')
      await t.card(YU).takeBack('撤回')
      await t.says('登录已经过期', t.gate)
      const said = await t.gate.innerText()
      if (on === 'only chosen') assert(said.includes('选好还没交上的图') && !said.includes(MAY), said)
      else assert(/可能已经交上.*先看现在的状态/.test(said) && !/没有交|没交上|还没交/.test(said), said)
      await t.nothingLeft()
      if (on === 'no answer') await t.shot('expired-after-no-answer')
      await t.set('release=1')
    }
  },

  async 'C3 no answer, and another parent since: nothing of it said'(t) {
    await t.start()
    await t.card().lose(await good(1))
    const other = await t.beside()
    await other.open('/login/')
    await other.page.locator('[data-step="done"] [data-sign-out]').click()
    await other.page.getByText('已经退出。').waitFor()
    await other.signIn(YI, '')
    await other.page.locator('[data-step="done"]').waitFor()
    await t.ready(TUAN)
    assert.equal(await t.card().cancel.count(), 0)
    assert(!(await t.p.innerText()).includes(MAY))
    await t.nothingLeft()
  },

  async 'C3 not received, then refused as one the school never had: not handed in'(t) {
    await t.start()
    const c = t.card()
    // The line broken halfway, and then the school's own look at it.
    await t.line(1_500_000)
    await t.set('fault=submit:cut-halfway')
    await c.send((await edge())[0][2])
    await c.says(LOST, 32_000)
    await t.line(-1)
    await t.set('fault=submit:not_transparent')
    await c.submit.click()
    await c.saysNot(WORDS.not_transparent, /可能/)
    await c.cancel.click()
    await c.saysNot('已经取消，这张图没有交', /可能/)
    assert.equal((await t.pictures()).length, 0)
  },

  async 'C3 what is read late takes the place of nothing newer, nor the focus'(t) {
    await t.start()
    const c = t.card()
    await t.card(YU).handIn(await good(7))
    await c.lose(await good(1))
    await t.set('fault=list:held&times=1')
    await c.cancel.click()
    await t.held()
    // Another one chosen meanwhile, and sent without agreeing to it.
    await c.choose(await good(2))
    await c.submit.click()
    const button = t.card(YU).el.getByRole('button', { name: /^撤回 / })
    await button.focus()
    await t.set('release=1')
    await c.standing('等审核').waitFor()
    await new Promise((r) => setTimeout(r, 500))
    await c.preview.getByText('勾选以后才能提交').waitFor()
    assert.equal((await c.outcome.innerText()).trim(), '', 'the late words are dropped')
    assert(await button.evaluate((e) => e === document.activeElement), 'the focus stays')
  },

  async 'C3 taking back without an answer or a reading, then refused'(t) {
    await t.start()
    const c = t.card()
    await c.handIn(await good(1))
    await t.set('fault=delete:lost,list:internal_error')
    await c.takeBack('撤回')
    await c.says('现在的状态没有读到')
    await t.set('fault=delete:rate_limited')
    await c.takeBack('撤回')
    await c.saysNot('请求太频繁了，学校没有处理这一次。上一次没有收到学校的答复', /还没有撤掉/)
    await t.shot('take-back-refused-after-no-answer')
    // It had been: asked again, the school says so.
    await t.set('fault=none')
    await c.takeBack('撤回')
    await c.says('已经撤回')
    assert.equal((await t.pictures('withdrawn')).length, 1)
  },

  async 'C4 received just as the parent signs out in another tab'(t) {
    await t.start()
    await t.set('fault=submit:held&times=1')
    await t.card().send(await good())
    await t.held()
    await t.outBeside()
    await t.says('家长可以在这里', t.gate)
    await t.set('release=1')
    await t.nothingLeft()
    assert(!(await t.p.innerText()).includes('有图学校已经收到'))
    await t.shot('received-then-expired')
    await t.start()
    assert.deepEqual(await t.card().badges(), ['等审核'])
  },

  async 'C4 received, and the sign-in run out before its state was read'(t) {
    await t.start()
    await t.card().choose(await good())
    await t.card().agree.check()
    await t.set('fault=list:expired&times=1')
    await t.card().submit.click()
    await t.expired(['有图学校已经收到', STATE], /还没交上|再选一次|可能|撤/)
    assert.equal((await t.pictures('waiting')).length, 1)
  },

  async 'C4 received, its state not read, and the sign-in run out later'(t) {
    await t.start()
    await t.card(YU).handIn(await good(2))
    await t.card().choose(await good(1))
    await t.card().agree.check()
    await t.set('fault=list:internal_error&times=1')
    await t.card().submit.click()
    await t.card().says('现在的审核状态没有读到')
    await t.set('fault=delete:expired&times=1')
    await t.card(YU).takeBack('撤回')
    await t.expired(['有图学校已经收到', STATE], /还没交上|再选一次|可能|撤/)
  },

  async 'C4 nothing begun, and the sign-in run out'(t) {
    await t.start()
    await t.card().handIn(await good())
    await t.set('fault=delete:expired&times=1')
    await t.card().takeBack('撤回')
    await t.expired(['请重新登录'], /还没交上|再选一次|收到|可能|撤|状态/)
    assert.equal((await t.pictures('waiting')).length, 1)
  },

  async 'C4 taken back or down, and the sign-in run out before the state was read'(t) {
    for (const label of ['撤回', '撤下']) {
      await t.set('reset=1')
      await t.start()
      await t.card().handIn(await good())
      if (label === '撤下') {
        await t.set('approve=1')
        await t.open()
        await t.ready()
      }
      await t.set('fault=list:expired&times=1')
      await t.card().takeBack(label)
      await t.expired(['有图已经撤掉', '请重新登录'], /还没交上|再选一次|收到|可能/)
      assert.equal((await t.pictures('withdrawn')).length, 1)
    }
  },

  async 'C4 taking back without an answer, and the sign-in run out before the state was read'(t) {
    // Not taken back, or taken back: nobody knows.
    for (const how of ['cut', 'cut-after']) {
      await t.set('reset=1')
      await t.start()
      await t.card().handIn(await good())
      await t.set(`fault=delete:${how},list:expired`)
      await t.card().takeBack('撤回')
      await t.expired(['可能还没有撤掉', STATE], /还没交上|再选一次|已经撤/)
      await t.set('fault=none')
    }
    await t.shot('take-back-then-expired')
  },

  async 'C4 one received and another only chosen, and the sign-in run out'(t) {
    await t.start()
    await t.card(YU).choose(await good(2))
    await t.card().choose(await good(1))
    await t.card().agree.check()
    await t.set('fault=list:expired&times=1')
    await t.card().submit.click()
    await t.expired(['有图学校已经收到', '另外有图选好了还没交上，要交请再选一次', STATE], /可能|撤/)
    await t.shot('two-then-expired')
  },

  async 'C4 one taken back without an answer and another on its way, and the sign-in run out'(t) {
    await t.start()
    await t.card().handIn(await good(1))
    await t.set('fault=submit:held&times=1')
    await t.card(YU).send(await good(2))
    await t.held()
    await t.set('fault=delete:cut,list:expired')
    await t.card().takeBack('撤回')
    await t.expired([MAY, '可能还没有撤掉', STATE], /还没交上|再选一次|已经撤|学校已经收到/)
    await t.set('release=1')
  },

  async 'C4 taking back not answered yet, and another found the sign-in run out'(t) {
    await t.start()
    await t.card().handIn(await good(1))
    await t.card(YU).choose(await good(2))
    await t.card(YU).agree.check()
    await t.set('fault=delete:held&times=1')
    await t.card().takeBack('撤回')
    await t.held()
    await t.set('fault=submit:expired&times=1')
    await t.card(YU).submit.click()
    await t.expired(['可能还没有撤掉', '还没交上', STATE], /已经撤|已经交上/)
    await t.set('release=1')
  },

  async 'C4 refused and still on the page, and the sign-in run out: not handed in'(t) {
    const as = '登录已经过期。选好还没交上的图已经从这一页清掉，请重新登录，再选一次。'
    await t.start()
    await t.card(YU).handIn(await good(2))
    await t.set('fault=submit:not_transparent&times=1')
    await t.card().send(await good(1))
    await t.card().says(WORDS.not_transparent)
    await t.set('fault=delete:expired&times=1')
    await t.card(YU).takeBack('撤回')
    await t.expired([as], /可能|收到|撤/)
    // A try without an answer first, and then the school's word that it never had it.
    for (const fault of ['portrait_daily_limit', 'portrait_closed']) {
      await t.set('reset=1')
      await t.start()
      await t.card().lose(await good(1), 'cut')
      await t.set(`fault=submit:${fault},list:expired`)
      await t.card().submit.click()
      await t.expired([as], /可能|收到|撤/)
      await t.set('fault=none')
    }
  },

  async 'C4 received or taken back, and another parent since: nothing of it said'(t) {
    for (const did of ['received', 'taken back']) {
      await t.set('reset=1')
      await t.start()
      const c = t.card()
      if (did === 'received') {
        await t.set('fault=submit:held&times=1')
        await c.send(await good())
      } else {
        await c.handIn(await good())
        await t.set('fault=delete:held&times=1')
        await c.takeBack('撤回')
      }
      await t.held()
      await t.outBeside(YI)
      await t.set('release=1')
      await t.ready(TUAN)
      const said = await t.p.innerText()
      assert(!/收到|交上|撤|再选/.test(said), said)
      await t.nothingLeft()
      await t.signOut()
      await t.signedOut()
    }
  },

  // Two things at once: what one of them reads shows how the other's picture stands, and then, at that one's own reading,
  // the sign-in has run out.
  async 'C5 received, seen by the reading after taking back another student\'s, and the sign-in run out'(t) {
    await t.start()
    await t.card(YU).handIn(await good(2))
    await receivedMeanwhile(t, t.card(YU), '撤回')
    await t.shot('received-seen-then-expired')
  },

  async 'C5 received, seen by the reading after taking down the same student\'s, and the sign-in run out'(t) {
    await t.start()
    await t.card().handIn(await good(2))
    await t.set('approve=1')
    await t.open()
    await t.ready()
    await receivedMeanwhile(t, t.card(), '撤下')
  },

  async 'C5 taken back, seen by another\'s reading, and the sign-in run out'(t) {
    await t.start()
    await t.card().handIn(await good(1))
    await takenBackMeanwhile(t)
    await t.expired(['有图已经撤掉', '请重新登录'], /还没交上|再选一次|收到|可能/)
  },

  async 'C5 taken back without an answer, seen by another\'s reading, and the sign-in run out'(t) {
    await t.start()
    await t.card().handIn(await good(1))
    await takenBackMeanwhile(t, 'cut-after')
    await t.expired(['可能还没有撤掉', STATE], /还没交上|再选一次|已经收到|已经交上/)
  },

  async 'C5 handed in and taken back, both without an answer, seen by another\'s reading, and the sign-in run out'(t) {
    await t.start()
    await t.card().lose(await good(1))
    await takenBackMeanwhile(t, 'cut-after')
    await t.expired(['可能还没有撤掉', STATE], /还没交上|再选一次|已经收到|已经交上/)
  },

  async 'C5 received, and taken back before its own reading, and the sign-in run out'(t) {
    await t.start()
    await t.card(YU).handIn(await good(2))
    await t.set('fault=submit:held&times=1')
    await t.card().send(await good(1))
    await t.held()
    // Three readings: after taking back the other's; the one of the picture received, held; the one after taking it back.
    const [first, second] = [Promise.withResolvers(), Promise.withResolvers()]
    let asked = 0
    await t.page.route('**/v1/parent/portraits', async (route) => {
      await [first, second][asked++]?.promise
      await route.continue()
    })
    await t.card(YU).takeBack('撤回')
    await until(() => asked === 1, 'not read')
    await t.answered('POST', () => t.set('release=1'))
    first.resolve()
    await t.card().standing('等审核').waitFor()
    await until(() => asked === 2, 'not read again')
    await t.answered('DELETE', () => t.card().takeBack('撤回'))
    await t.set('fault=list:expired&times=1')
    second.resolve()
    await t.expired(['有图已经撤掉', '请重新登录'], /还没交上|再选一次|收到|可能/)
  },

  async 'C5 taken back, asked again by the browser itself, and the sign-in run out before the state was read'(t) {
    await t.start()
    await t.card().handIn(await good())
    // Broken off once: the browser sends it again, and the school says that the picture is not there any more.
    await t.set('fault=delete:cut-after,list:expired&times=1')
    await t.card().takeBack('撤回')
    await t.expired(['可能还没有撤掉', STATE], /还没交上|再选一次|已经收到|已经交上/)
    assert.equal((await t.pictures('withdrawn')).length, 1)
  },

  async 'C5 taking back tried again after no answer, and the sign-in run out before the state was read'(t) {
    await t.start()
    await t.card().handIn(await good())
    await t.set('fault=delete:cut-after,list:internal_error')
    await t.card().takeBack('撤回')
    await t.card().says('可能还没有撤掉')
    // It was taken back: the school says that it is not there any more.
    await t.set('fault=list:expired&times=1')
    await t.card().takeBack('撤回')
    await t.expired(['可能还没有撤掉', STATE], /还没交上|再选一次|已经收到|已经交上/)
  },

  async 'C5 handed in and taken back, both without an answer, seen gone later, and the sign-in run out'(t) {
    await t.start()
    await t.card().lose(await good(1))
    await t.card(YU).handIn(await good(2))
    await t.card().standing('等审核').waitFor()
    await t.set('fault=delete:cut-after,list:internal_error')
    await t.card().takeBack('撤回')
    await t.card().says('可能还没有撤掉')
    await t.set('fault=none')
    await t.card(YU).takeBack('撤回')
    await t.card().standing('已撤销').waitFor()
    await t.card(YU).handIn(await good(3))
    await t.set('fault=delete:expired&times=1')
    await t.card(YU).takeBack('撤回')
    await t.expired(['可能还没有撤掉', STATE], /还没交上|再选一次|已经收到|已经交上/)
  },

  async 'C5 received and taken back at once, both told, and the sign-in run out later: nothing of them said'(t) {
    await t.start()
    await t.card(YU).handIn(await good(2))
    await t.set('fault=submit:held&times=1')
    await t.card().send(await good(1))
    await t.held()
    await t.card(YU).takeBack('撤回')
    await t.set('release=1')
    await t.card().says(RECEIVED)
    await t.card(YU).says('已经撤回')
    await t.set('fault=delete:expired&times=1')
    await t.card().takeBack('撤回')
    await t.expired(['请重新登录'], /还没交上|再选一次|收到|可能|撤|状态/)
  },

  async 'N3 the picture gone from the page: chosen again, not pressed again'(t) {
    await t.start()
    const [c, yu] = [t.card(DOU), t.card(YU)]
    const big = (await edge())[0][2]
    for (const fault of ['cut-after', 'rate_limited', 'portrait_agree', 'portrait_busy', 'invalid_request', 'portrait_key_reused']) {
      await t.set('reset=1')
      await t.open()
      await t.ready()
      await yu.handIn(await good(2))
      await t.set('approve=1')
      await yu.handIn(await good(3))
      const from = t.posts.length
      await t.line(big.length / 12)
      await t.set(`fault=submit:${fault}&times=1`)
      await c.send(big)
      await until(async () => (await t.set()).sending === 1, 'not on its way')
      // Gone with one thing another student did, and there again with the next.
      await t.set(`gone=${DOU}`)
      await yu.takeBack('撤回')
      await c.el.waitFor({ state: 'detached' })
      await t.told('正在上传', DOU)
      await t.set('gone=')
      await yu.takeBack('撤下')
      await c.el.waitFor()
      await t.line(-1)
      await c.saysNot('图已经不在这一页，要交请重新选图', /再点|还在这一页/)
      assert.equal(await c.submit.count(), 0)
      if (fault === 'cut-after') await t.shot('chosen-again')
      await c.send(big)
      await c.says(RECEIVED)
      assert.equal(new Set(t.posts.slice(from)).size, fault === 'portrait_key_reused' ? 2 : 1, `${fault}: its key`)
      assert.equal((await t.pictures()).filter((p) => p.studentId === DOU).length, 1)
    }
  },

  async 'B11 every refusal after a try without an answer'(t) {
    await t.start()
    const c = t.card()
    const never = ['portrait_agree', 'portrait_daily_limit', 'payload_too_large', 'portrait_closed', 'format', 'animated', 'broken', 'dimensions', 'too_short', 'too_wide', 'not_transparent', 'empty']
    for (const fault of ['portrait_slow', 'portrait_busy', 'rate_limited', 'forbidden_origin', 'invalid_request', 'internal_error', 'cut', 'portrait_student', 'portrait_key_reused', ...never]) {
      await t.set('reset=1')
      await t.open()
      await t.ready()
      // Refused as one the school never had: only when it did not have it.
      await c.lose(await good(1), 'cut')
      await t.set(`fault=submit:${fault}`)
      await c.submit.click()
      if (fault === 'portrait_agree') await c.preview.getByText('学校没有收到这项确认').waitFor()
      else await c.outcome.getByText(/没有交上|没有收下|可能/).filter({ hasNotText: '正在' }).first().waitFor()
      const said = await c.outcome.innerText()
      const sure = never.includes(fault) || fault === 'portrait_key_reused'
      if (['internal_error', 'cut'].includes(fault)) assert(said.includes('可能还没有交上'), `${fault}: ${said}`)
      else assert(sure ? !/可能/.test(said) : said.includes(MAY) && !NOT.test(said), `${fault}: ${said}`)
      if (!(await c.submit.count())) continue
      await c.cancel.click()
      await c.saysNot('已经取消', sure ? /可能/ : NOT)
      if (!sure) await c.says(MAY)
    }
    assert.equal((await t.pictures()).length, 0)
  },

  async 'B11 every refusal, and what stays'(t) {
    await t.start()
    const c = t.card()
    for (const [fault, says, stays = true] of [
      ['portrait_agree', null],
      ['portrait_slow', '上传太慢，学校没有收完，这张图没有交上。请换个网络，或者换一张小一点的图'],
      ['portrait_busy', '学校正忙，或者上一次交的还在处理'],
      ['portrait_key_reused', '请再点一次'],
      ['portrait_daily_limit', '今天已经交了 5 次'],
      ['rate_limited', '请求太频繁了，这张图还没有交上。图还在这一页，过一会儿再点'],
      ['payload_too_large', WORDS.size],
      ['forbidden_origin', '这个网址不能交图'],
      ['invalid_request', '学校没有接受这张图'],
      ['internal_error', '没有收到学校的答复'],
      ['cut', '没有收到学校的答复'],
      ...['format', 'animated', 'broken', 'dimensions', 'too_short', 'too_wide', 'not_transparent', 'empty'].map((r) => [r, WORDS[r]]),
      ['portrait_closed', '交形象图已经关闭，这张图没有交上', false],
      ['portrait_student', '这名学生现在不能交图', false],
    ]) {
      if (!(await c.submit.count())) await c.choose(await good())
      await c.agree.check()
      await t.set(`fault=submit:${fault}`)
      await c.submit.click()
      if (says) await c.says(says).catch(async () => assert.fail(`${fault}: ${await c.outcome.innerText()}`))
      else {
        await c.preview.getByText('学校没有收到这项确认').waitFor()
        assert.equal((await c.outcome.innerText()).trim(), '', 'nothing says any more that the school is looking at it')
      }
      if (says) assert(!(await c.preview.locator('fieldset').allInnerTexts()).join().includes('没有收到这项确认'), `${fault}: what was said before is gone`)
      const words = await c.outcome.innerText()
      if (fault === 'rate_limited') assert(!/今天|5 次/.test(words), words)
      assert(!words.includes('已经收到'), fault)
      assert.equal(await c.submit.count(), stays ? 1 : 0, fault)
      if (['portrait_slow', 'rate_limited', 'too_wide'].includes(fault)) await t.shot(fault)
    }
    assert.equal((await t.pictures()).length, 0)
    assert.notEqual(t.posts[3], t.posts[4], 'a new key after portrait_key_reused')
  },

  async 'B11 the state not read after it was received'(t) {
    await t.start()
    const c = t.card()
    await c.choose(await good())
    await c.agree.check()
    await t.set('fault=list:internal_error&times=1')
    await c.submit.click()
    await c.says('学校已经收到这张图。现在的审核状态没有读到')
    assert.equal((await t.pictures()).length, 1)
  },

  async 'B11 the school out of reach'(t) {
    await t.signIn(JIA, '/')
    for (const [fault, says] of [['hang', '暂时连不上学校'], ['cut', '暂时连不上学校'], ['rate_limited', '请求太频繁了'], ['internal_error', '没有读到']]) {
      await t.set(`fault=list:${fault}`)
      const took = await timed(async () => {
        await t.open()
        await t.says(says, t.gate)
      })
      assert(took < 8000, `${fault}: ${took} ms`)
      assert(!/没有开放|没有在校/.test(await t.gate.innerText()), fault)
    }
    await t.shot('unreachable')
    await t.set('fault=none')
    await t.gate.getByRole('button', { name: '重试' }).click()
    await t.ready()
  },

  async 'C01 C02 one in place of another'(t) {
    await t.start()
    const c = t.card()
    await c.handIn(await good(1))
    await c.handIn(await good(2))
    assert.deepEqual((await t.pictures('waiting')).map((p) => p.id), [2])
    await t.set('approve=2')
    await c.handIn(await good(3))
    assert.deepEqual(await c.badges(), ['展示中', '等审核'])
    assert.deepEqual((await t.pictures('shown')).map((p) => p.id), [2])
    await t.set('reject=3&reason=infringement')
    await t.open()
    await t.ready()
    await c.standing('没通过').getByText('原因：可能侵权').waitFor()
    assert((await c.badges()).includes('展示中'))
  },

  async 'C03 taking back, asked once, each of two by itself'(t) {
    await t.start()
    const c = t.card()
    await c.handIn(await good(1))
    await t.set('approve=1')
    await c.handIn(await good(2))
    // Asked, and not done: the way out has the focus, and Escape is the same.
    await c.el.getByRole('button', { name: /^撤下 / }).click()
    await c.el.getByText('撤下这张已经通过的图？').waitFor()
    await t.shot('asked')
    assert.equal(await t.page.evaluate(() => document.activeElement.textContent.trim()), '先不')
    await t.page.keyboard.press('Escape')
    assert(await c.el.getByRole('button', { name: /^撤下 / }).evaluate((e) => e === document.activeElement))
    assert.equal((await t.pictures('shown')).length, 1)
    await c.takeBack('撤下')
    await c.says('已经撤下，不再展示')
    assert.deepEqual((await c.badges()).toSorted(), ['已撤销', '等审核'].toSorted())
    await c.takeBack('撤回')
    await c.says('已经撤回')
    assert.equal((await t.pictures()).filter((p) => ['waiting', 'shown'].includes(p.is)).length, 0)
    const history = await c.badges()
    assert(history.length && history.every((label) => label === '已撤销'))
    await t.page.reload()
    await t.ready()
    assert.deepEqual(await c.badges(), history)
    // Refused, or the answer lost.
    await c.handIn(await good(3))
    await t.set('fault=delete:rate_limited&times=1')
    await c.takeBack('撤回')
    await c.says('请求太频繁了，这张图还没有撤掉。过一会儿再点一次')
    await t.set('fault=delete:cut')
    await c.takeBack('撤回')
    await c.says('可能还没有撤掉')
    await t.set('fault=delete:lost&times=1')
    await c.takeBack('撤回')
    await c.says('已经撤回')
    assert.equal((await t.pictures('waiting')).length, 0)
  },

  async 'C05 taken back just as it passed'(t) {
    await t.start()
    const c = t.card()
    await c.handIn(await good(1))
    await t.set('approve=1')
    await c.handIn(await good(2))
    await t.set('approve=2')
    await c.takeBack('撤回')
    await c.says('已经撤回')
    assert.equal((await t.pictures()).filter((p) => ['waiting', 'shown'].includes(p.is)).length, 0)
    assert.deepEqual(await c.badges(), ['已撤销'])
  },

  async 'C06 taken down just as another took its place'(t) {
    await t.start()
    const c = t.card()
    await c.handIn(await good(1))
    await t.set('approve=1')
    await c.handIn(await good(2))
    await t.set('approve=2')
    await c.takeBack('撤下')
    await c.says('图片已经变化')
    assert.deepEqual((await t.pictures('shown')).map((p) => p.id), [2])
    assert.deepEqual(await c.badges(), ['展示中'])
    await t.shot('changed')
  },

  async 'the sign-in run out'(t) {
    await t.start()
    await t.card().choose(await good())
    await t.card().agree.check()
    await t.set('fault=submit:expired&times=1')
    await t.card().submit.click()
    await t.says('登录已经过期', t.gate)
    await t.nothingLeft()
    await t.signedOut()
    await t.shot('expired')
    await t.gate.getByRole('link', { name: '家长登录' }).click()
    await t.page.waitForURL('**/login/**')
    await t.start()
    await t.card().handIn(await good())
    await t.set('fault=delete:expired&times=1')
    await t.card().takeBack('撤回')
    await t.says('登录已经过期', t.gate)
    await t.nothingLeft()
  },

  async 'signed out: nothing left for anyone'(t) {
    await t.start()
    await t.card().handIn(await good(1))
    await t.card(YU).choose(await good(2))
    await t.signOut()
    await t.says('家长可以在这里', t.gate)
    await t.nothingLeft()
    await t.start(YI, TUAN)
    await t.nothingLeft()
    await t.signOut()
    await t.says('家长可以在这里', t.gate)
    await t.start()
    assert.equal(await t.p.locator('canvas').count(), 0)
  },

  async 'visible logout retires the open confirmation and cannot delete a picture'(t) {
    await t.start()
    const c = t.card()
    await c.handIn(await good(1))
    const other = await t.beside()
    await other.open('/login/')
    const held = await other.stop('**/parent/logout')
    await c.el.getByRole('button', { name: /^撤回 / }).click()
    const yes = c.el.getByRole('button', { name: '确定撤回' })
    await yes.evaluate((b) => (window.oldConfirmation = b))
    const deletes = []
    t.page.on('request', (r) => { if (r.method() === 'DELETE') deletes.push(true) })
    await other.page.locator('[data-step="done"] [data-sign-out]').click()
    await held.asked
    assert(await t.page.evaluate(() => !document.hidden))
    assert(await other.page.evaluate(() => !document.hidden))
    await yes.waitFor({ state: 'detached' })
    await t.nothingLeft()
    await t.page.evaluate(() => window.oldConfirmation.click())
    await new Promise((r) => setTimeout(r, 200))
    await t.nothingLeft()
    assert.equal(deletes.length, 0)
    assert.equal((await t.pictures('waiting')).length, 1)
    held.go()
    await t.says('家长可以在这里', t.gate)
    await t.nothingLeft()
    await t.start()
    await t.card().standing('等审核').waitFor()
  },

  async 'signing out has no answer yet, and handing in meanwhile'(t) {
    await t.start()
    const c = t.card()
    await c.choose(await good())
    await c.agree.check()
    await c.submit.evaluate((b) => (window.submitButton = b))
    // The questionnaire's switch holds the answer to signing out.
    await t.get('/mock/questionnaire?fault=logout:held&times=1')
    await t.signOut()
    await until(async () => (await t.get('/mock/questionnaire')).held, 'signing out was not held')
    await t.page.evaluate(() => window.submitButton.click())
    assert.equal(await t.p.locator('[data-submit]').count(), 0)
    await t.nothingLeft()
    await t.get('/mock/questionnaire?release=1')
    await t.says('家长可以在这里', t.gate)
    await t.nothingLeft()
    assert.equal((await t.pictures()).length, 0)
  },

  async 'signing out while handing in, then another parent, or the same one'(t) {
    for (const [email, id] of [[YI, TUAN], [JIA, DOU]]) {
      await t.set('reset=1')
      await t.start()
      const c = t.card()
      await t.set('fault=submit:held&times=1')
      await c.send(await good())
      await t.held()
      // The page's loading again is stopped as well: what it shows meanwhile counts. Nobody outside can look into a page
      // that is on its way, so it notes that itself.
      await t.page.evaluate((look) => {
        const seen = []
        setInterval(() => {
          if (!document.querySelector('[data-students]').hidden) return
          seen.push(JSON.stringify(new Function(`return (${look})()`)()))
          sessionStorage.setItem('seen', JSON.stringify(seen))
        }, 10)
      }, String(left))
      const load = await t.stop(`${ORIGIN}/portrait/`)
      const leaving = t.signOut()
      await load.asked
      await new Promise((r) => setTimeout(r, 200))
      await t.set('release=1')
      await new Promise((r) => setTimeout(r, 300))
      load.go()
      await leaving
      await t.signedOut()
      const seen = JSON.parse(await t.page.evaluate(() => sessionStorage.getItem('seen')))
      assert(seen.length > 20, `looked ${seen.length} times`)
      assert.deepEqual([...new Set(seen)], ['[0]'])
      await t.page.unroute(`${ORIGIN}/portrait/`)
      await t.says('家长可以在这里', t.gate)
      await t.nothingLeft()
      await t.start(email, id)
      assert.equal(await t.p.locator('canvas').count(), 0)
      if (email === YI) await t.nothingLeft()
      // The school had it by then: its own parent finds it waiting.
      else assert.deepEqual(await t.card().badges(), ['等审核'])
      await t.signOut()
      await t.says('家长可以在这里', t.gate)
    }
  },

  async 'back and forward: the same parent, then another'(t) {
    await t.start()
    await t.card().handIn(await good(1))
    await t.card(YU).choose(await good(2))
    await t.page.locator('header a[href="/wall/"], header a[href="/docs/notices/"]').first().evaluate((a) => a.click())
    await t.page.waitForURL((u) => !u.pathname.startsWith('/portrait'))
    // What is there at the very first moment is no more than the outline.
    await t.set('fault=list:held&times=1')
    await t.back()
    await t.nothingLeft()
    await t.held()
    await t.kept()
    await t.nothingLeft()
    await t.set('release=1')
    await t.ready()
    assert.deepEqual(await t.card().badges(), ['等审核'])
    await t.card(YU).el.locator('canvas').first().waitFor()
    await t.forward()
    await t.back()
    await t.ready()
    // Out on the sign-in page, and another parent in.
    await t.open('/login/')
    await t.page.locator('[data-step="done"] [data-sign-out]').click()
    await t.page.getByText('已经退出。').waitFor()
    await t.back()
    await t.says('家长可以在这里', t.gate)
    await t.nothingLeft()
    await t.forward()
    await t.signIn(YI, '')
    await t.page.locator('[data-step="done"]').waitFor()
    for (const go of ['back', 'forward', 'back']) {
      await t[go]()
      if (go === 'forward') continue
      await t.nothingLeft()
      await t.ready(TUAN)
      await t.nothingLeft()
    }
  },

  async 'another parent in another tab'(t) {
    await t.start()
    await t.card().choose(await good())
    await t.card().agree.check()
    const other = await t.beside()
    await other.open('/login/')
    await other.page.locator('[data-step="done"] [data-sign-out]').click()
    await other.page.getByText('已经退出。').waitFor()
    await other.signIn(YI, '')
    await other.page.locator('[data-step="done"]').waitFor()
    await t.ready(TUAN)
    await t.nothingLeft()
    assert.equal(await t.card().submit.count(), 0)
    await t.shot('another-parent')
    assert.equal((await t.pictures()).length, 0)
  },

  async 'I04 a school before it: the rest as before'(t) {
    await t.set('school=old')
    for (const signedIn of [false, true]) {
      if (signedIn) await t.signIn(JIA)
      else await t.open()
      await t.says('现在没有开放交形象图', t.gate)
      assert.equal(await t.p.locator('input').count(), 0)
    }
    await t.page.locator('.wide-account summary').click()
    await t.page.locator('.wide-account [data-account-questionnaire]').waitFor()
    for (const w of await t.page.locator('[data-account-portrait]').all()) assert(await w.isHidden())
    await t.shot('old-school')
    await t.open('/questionnaire/')
    await t.page.getByLabel('满意', { exact: true }).check()
    await t.page.locator('[data-questionnaire] [data-submit]').click()
    await t.page.locator('[data-questionnaire]').getByText('学校已经收到').waitFor()
    await t.open('/replays/')
    await t.page.locator('[data-items] a').first().waitFor()
    await t.open('/poetry/')
    const like = t.page.locator('button[aria-pressed]').first()
    const was = await like.getAttribute('aria-pressed')
    await like.click()
    await t.page.waitForFunction(([b, w]) => b.getAttribute('aria-pressed') !== w, [await like.elementHandle(), was])
    await t.signOut()
    await t.signedOut()
  },

  async 'I01 I03 no width too narrow, and contrast, by day and at night'(t) {
    await t.set(`anonymous=${YU}`)
    await t.start()
    await t.card(DOU).handIn(await good(1))
    await t.set('approve=1')
    await t.card(DOU).handIn(await good(2))
    await t.card(YU).handIn(await good(3))
    await t.set(`reject=3&reason=other&note=${encodeURIComponent('字'.repeat(60) + 'x'.repeat(40))}`)
    await t.open()
    await t.ready()
    await t.card(DOU).el.getByRole('button', { name: /^撤下 / }).click()
    // The widest there may be, and one that will not be sent yet: its error shows.
    await t.card(DOU).choose((await edge())[3][2])
    await t.card(DOU).submit.click()
    await t.card(YU).pick(Buffer.from('no picture'))
    await t.card(YU).says(WORDS.format)
    for (const colorScheme of ['light', 'dark']) {
      await t.page.emulateMedia({ colorScheme })
      for (const width of [320, 390, 768, 1440]) {
        await t.page.setViewportSize({ width, height: 900 })
        assert.deepEqual(await wrongLayout(t.page, '[data-portrait]'), [], `${width} ${colorScheme}`)
        await t.shot(`all-${width}-${colorScheme}`)
      }
      assert.deepEqual(await lowContrast(t.page, '[data-portrait]'), [], colorScheme)
    }
  },

  async 'I02 by keyboard alone, and what is said aloud'(t) {
    await t.start()
    const c = t.card()
    await t.page.locator('h1').click()
    const press = async (key) => t.page.keyboard.press(key)
    const to = async (what) => {
      for (let i = 0; i < 60; i++) {
        await press('Tab')
        if (await what.evaluate((e) => e === document.activeElement)) break
      }
      assert(await what.evaluate((e) => e === document.activeElement && e.matches(':focus-visible')), 'reached, and seen to be')
      const seen = await what.evaluate((e) => [e, e.closest('label')].some((x) => x && (getComputedStyle(x).outlineStyle !== 'none' || getComputedStyle(x).boxShadow !== 'none')))
      assert(seen, 'the focus can be seen')
    }
    const picker = c.el.getByRole('button', { name: '给 豆豆 #0012 选图片' })
    await to(picker)
    // The browser is to hand its file chooser over before the key is pressed, or it may open its own.
    t.page.on('filechooser', () => {})
    await t.page.evaluate(() => {})
    const [chooser] = await Promise.all([t.page.waitForEvent('filechooser'), press('Enter')])
    await chooser.setFiles({ name: 'a.png', mimeType: 'image/png', buffer: await good() })
    await c.submit.waitFor()
    await t.page.locator('h1').click()
    await to(c.agree)
    await press('Space')
    await to(c.submit)
    await press('Enter')
    await c.says(RECEIVED)
    assert(await c.outcome.evaluate((e) => e === document.activeElement), 'the focus is where the news is')
    assert.equal(await c.outcome.getAttribute('role'), 'status')
    assert.equal(await t.gate.getAttribute('role'), 'status')
    await t.page.locator('h1').click()
    await to(c.el.getByRole('button', { name: /^撤回 / }))
    await press('Enter')
    await press('Shift+Tab')
    await press('Enter')
    await c.says('已经撤回')
    assert.equal((await t.pictures('waiting')).length, 0)
  },

  async 'the browser that gives made-up pixels: the school decides'(t) {
    await t.page.addInitScript(() => {
      const real = CanvasRenderingContext2D.prototype.getImageData
      CanvasRenderingContext2D.prototype.getImageData = function (...a) {
        const d = real.apply(this, a)
        for (let i = 3; i < d.data.length; i += 4) d.data[i] = 255
        return d
      }
    })
    await t.start()
    const c = t.card()
    await c.send(await good())
    await c.says(RECEIVED)
    await c.choose((await bad()).find(([n]) => n.startsWith('7'))[2])
    await c.preview.getByText('以学校的检查为准').waitFor()
    await c.agree.check()
    await c.submit.click()
    await c.says(WORDS.too_short)
  },

  async 'I04 without scripts'(t) {
    await t.open()
    assert(await t.p.locator('noscript p', { hasText: '请打开脚本后再来' }).isVisible())
    assert(await t.p.locator('.ui-skeleton').isHidden())
  },
}

/** Something is said there, and not this. */
/** One on its way while `other` takes one back: received, then seen by that one's reading, then the sign-in run out. */
async function receivedMeanwhile(t, other, label) {
  await t.set('fault=submit:held&times=1')
  await t.card().send(await good(1))
  await t.held()
  const reading = await t.twoReadings()
  await other.takeBack(label)
  await reading.asked
  await t.answered('POST', () => t.set('release=1'))
  reading.go()
  await t.expired(['有图学校已经收到', STATE], /还没交上|再选一次|可能|撤/)
  assert.equal((await t.pictures('waiting')).length, 1)
}

/** The first student's taken back while another's reading waits, which then sees it gone; then the sign-in run out. */
async function takenBackMeanwhile(t, how) {
  await t.card(YU).handIn(await good(2))
  await t.card().standing('等审核').waitFor()
  const reading = await t.twoReadings()
  await t.card(YU).takeBack('撤回')
  await reading.asked
  if (how) await t.set(`fault=delete:${how}`)
  await t.answered('DELETE', () => t.card().takeBack('撤回'))
  assert.equal((await t.pictures('withdrawn')).length, 2)
  reading.go()
}

async function notSaid(where, words) {
  await where.locator('.ui-notice').waitFor({ timeout: 15_000 })
  const said = await where.innerText()
  assert(!said.includes(words), said)
}

const thumbSize = (img) => img.evaluate((e) => e.naturalWidth / e.naturalHeight)

// An upload that takes about 150 seconds: the school breaks it off after 120, or takes it.
for (const [what, limit] of [['broken off at 120 seconds', 120_000], ['taken', 0]]) {
  if (!process.argv.includes('--slow')) break
  scenarios[`J3 an upload of 150 seconds, ${what}`] = async (t) => {
    await t.start()
    await t.set(`limit=${limit}`)
    const c = t.card()
    const big = (await edge())[0][2]
    const slow = await t.context.newCDPSession(t.page)
    await slow.send('Network.enable')
    await slow.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: big.length / 150 })
    const took = await timed(async () => {
      await c.send(big)
      await c.says(limit ? /^上传太慢.*请换个网络，或者换一张小一点的图/ : RECEIVED, 200_000)
    })
    console.log(`        ${what}: ${Math.round(took / 1000)} s`)
    assert(took > 100_000)
    assert.equal((await t.pictures()).length, limit ? 0 : 1)
    await c.el.getByText(`今天还能交 ${limit ? 5 : 4} 次`).waitFor()
    await t.shot(limit ? 'slow-refused' : 'slow-taken')
  }
}

// The school is closed throughout. Keep a pre-withdrawal /me answer in flight
// while the other window removes the last approved picture.
for (const width of [1280, 390]) {
  for (const late of [false, true]) {
    scenarios[`account menu after the last picture, ${width}, ${late ? 'pending' : 'cached'}`] = (t) => checkMenu(t, width, late)
  }
}

async function closedPictures(t) {
  const headers = { 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Credentials': 'true' }
  const at = new Date().toISOString()
  const student = { studentId: DOU, aiName: '豆豆', shown: { id: 1, receivedAt: at }, waiting: { id: 2, receivedAt: at }, ended: [] }
  const me = () => ({ email: JIA, portraits: { open: false, kept: !!(student.waiting || student.shown) } })
  await t.context.route('**/parent/me', (r) => r.fulfill({ headers, json: me() }))
  await t.page.route('**/parent/portraits', (r) => r.fulfill({ headers, json: { open: false, students: [student] } }))
  const image = await good()
  await t.page.route('**/parent/portraits/*/image', (r) => r.fulfill({ contentType: 'image/png', body: image }))
  await t.page.route('**/parent/portraits/*', async (r) => {
    assert.equal(r.request().method(), 'DELETE')
    const id = Number(r.request().url().split('/').pop())
    student[id === 1 ? 'shown' : 'waiting'] = null
    student.ended.push({ id, at, result: 'withdrawn' })
    await r.fulfill({ headers, status: 204 })
  })
  await t.open()
  await t.ready()
  return me
}

for (const result of ['expired', 'offline', 'offline after expiry']) {
  scenarios[`identity check with a pending confirmation: ${result}`] = async (t) => {
    if (result === 'offline after expiry') await t.signIn(JIA, '')
    await closedPictures(t)
    const { page } = t
    const summary = page.locator('.wide-account summary')
    const card = t.card()
    await card.el.getByRole('button', { name: /^撤下 / }).click()
    const yes = card.el.getByRole('button', { name: '确定撤下' })
    await yes.evaluate((node) => { window.oldConfirmation = node })
    await summary.click()
    await page.locator('.wide-account [data-account-email]').waitFor()
    await summary.press('Escape')
    assert(await yes.evaluate((node) => node === window.oldConfirmation))
    if (result === 'offline after expiry') {
      await t.context.unroute('**/parent/me')
      await t.context.clearCookies()
    }
    let reads = 0
    let deletes = 0
    page.on('request', (r) => {
      if (r.method() === 'DELETE') deletes++
      if (r.url().endsWith('/parent/me')) reads++
    })
    await page.route('**/parent/me', async (route) => {
      if (result !== 'expired') return route.abort()
      await route.fulfill({
        status: 401, json: { error: { code: 'not_logged_in', portraits: { open: false } } },
        headers: { 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Credentials': 'true' },
      })
    }, { times: 1 })
    await summary.press('Enter')
    await page.locator('.wide-account [data-account-out]').waitFor()
    await yes.waitFor({ state: 'detached' })
    await t.nothingLeft()
    await page.evaluate(() => window.oldConfirmation.click())
    await page.waitForTimeout(120)
    assert.equal(reads, 1)
    assert.equal(deletes, 0)
    if (result !== 'expired') {
      await t.gate.getByText(/暂时连不上学校/).waitFor()
      if (result === 'offline after expiry') {
        const checked = page.waitForResponse((r) => r.url().endsWith('/parent/me'))
        await t.gate.getByRole('button', { name: '重试' }).click()
        assert.equal((await checked).status(), 401)
        await t.gate.getByText(/现在没有开放交形象图/).waitFor()
        await t.nothingLeft()
        assert.equal(reads, 2)
        assert.equal(deletes, 0)
        return
      }
      await t.gate.getByRole('button', { name: '重试' }).click()
      await t.ready()
      assert(await yes.isHidden())
      await card.takeBack('撤下')
      await card.says('已经撤下')
      assert.equal(deletes, 1)
    }
  }
}

for (const passive of [false, true]) {
  scenarios[`window check blocks a retained picture confirmation, ${passive ? 'passive expiry' : 'same parent'}`] = async (t) => {
    const me = await closedPictures(t)
    const { page } = t
    const card = t.card()
    await card.el.getByRole('button', { name: /^撤下 / }).click()
    const yes = card.el.getByRole('button', { name: '确定撤下' })
    const old = await yes.elementHandle()
    let deletes = 0
    let reads = 0
    page.on('request', (r) => {
      if (r.method() === 'DELETE') deletes++
      if (r.url().endsWith('/parent/me')) reads++
    })
    const asked = Promise.withResolvers()
    const release = Promise.withResolvers()
    await page.route('**/parent/me', async (route) => {
      asked.resolve()
      await release.promise
      if (passive) return route.continue()
      await route.fulfill({
        json: me(),
        headers: { 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Credentials': 'true' },
      })
    }, { times: 1 })
    if (passive) {
      const issuer = await t.beside()
      await issuer.open('/login/')
      await issuer.page.locator('[data-step="done"]').waitFor()
      await t.context.unroute('**/parent/me')
      await t.context.clearCookies()
      assert(await page.evaluate(() => !document.hidden) && await issuer.page.evaluate(() => !document.hidden))
      await issuer.page.locator('.wide-account summary').click()
    } else await page.locator('.wide-account summary').press('Enter')
    await asked.promise
    assert(await t.p.evaluate((root) => root.inert && !root.getClientRects().length))
    assert(await yes.isHidden())
    await old.evaluate((button) => button.click())
    await page.waitForTimeout(200)
    assert.equal(deletes, 0)
    assert.equal(reads, 1)
    const response = page.waitForResponse((r) => r.url().endsWith('/parent/me'))
    release.resolve()
    assert.equal((await response).status(), passive ? 401 : 200)
    if (passive) {
      await page.waitForFunction((node) => !node.isConnected, old)
      await t.nothingLeft()
      await old.evaluate((button) => button.click())
      await page.waitForTimeout(150)
      assert.equal(deletes, 0)
      assert.equal(reads, 1)
    } else {
      await yes.waitFor()
      assert(await old.evaluate((button) => button.isConnected))
      await yes.click()
      await card.says('已经撤下')
      assert.equal(deletes, 1)
    }
    await old.dispose()
  }
}

async function checkMenu(t, width, late) {
  const headers = { 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Credentials': 'true' }
  const me = await closedPictures(t)
  const { page, problems } = await t.beside()
  await page.setViewportSize({ width, height: 844 })
  await page.goto(ORIGIN + '/wall/')
  const wide = width > 1000
  const block = wide ? '.wide-account' : '.line-account'
  const summary = page.locator(wide ? '.wide-account summary' : 'details.menu > summary')
  const way = page.locator(block + ' [data-account-portrait]')
  const address = page.locator(block + ' [data-account-email]')
  await page.waitForFunction((email) => document.querySelector('[data-account-email]').textContent === email, JIA)
  assert(await page.evaluate(() => !document.hidden) && await t.page.evaluate(() => !document.hidden))
  await summary.click()
  await way.waitFor()
  assert.equal((await way.textContent()).trim(), '管理形象图')
  await summary.click()

  await t.card().takeBack('撤回')
  await t.card().says('已经撤回')
  await summary.press('Space')
  await way.waitFor()
  assert.equal((await way.textContent()).trim(), '管理形象图')
  await summary.click()

  const holds = []
  await page.route('**/parent/me', async (route) => {
    const json = me()
    const hold = holds.shift()
    if (!hold) return route.abort()
    hold.asked.resolve()
    await hold.release.promise
    await route.fulfill({ headers, json })
  })
  const hold = () => {
    const asked = Promise.withResolvers()
    const release = Promise.withResolvers()
    holds.push({ asked, release })
    return { asked: asked.promise, release: release.resolve }
  }
  const old = late ? hold() : null
  if (old) {
    await summary.press('Enter')
    await old.asked
    await summary.press('Space')
  }
  await t.card().takeBack('撤下')
  await t.card().says('已经撤下')
  assert.deepEqual(await t.card().badges(), ['已撤销', '已撤销'])

  // Sample the very first animation frame after native summary activation,
  // with no wait for the request, rendering, or a change in visibility.
  if (!late) assert.equal(await way.evaluate((e) => e.hidden), false, 'the closed menu still has the cached link')
  const fresh = hold()
  await summary.evaluate((target, selector) => {
    window.menuFrame = new Promise((resolve) => {
      target.addEventListener('click', () => requestAnimationFrame(() => {
        const b = document.querySelector(selector)
        const visible = (s) => !!b.querySelector(s).getClientRects().length
        resolve({
          open: target.parentElement.open,
          pending: visible('[data-account-check]'),
          address: !!b.querySelector('[data-account-email]').textContent,
          picture: visible('[data-account-portrait]'),
          replay: visible('[data-account-replays]'),
          logout: visible('[data-sign-out]'),
        })
      }), { once: true })
    })
  }, block)
  if (late) await summary.press('Enter')
  else await summary.click()
  const frame = await page.evaluate(() => window.menuFrame)
  console.log('frame', width, late ? 'pending' : 'cached', JSON.stringify(frame))
  assert.deepEqual(frame, { open: true, pending: true, address: false, picture: false, replay: false, logout: false })
  await fresh.asked
  await page.locator(block + ' [data-account-check]').scrollIntoViewIfNeeded()
  if (!late) await page.screenshot({ path: shots + 'menu-held-' + width + '.png' })
  fresh.release()
  await address.waitFor()
  assert.equal(await address.textContent(), JIA)
  assert(await way.isHidden())
  if (old) {
    const delivered = page.waitForResponse((r) => r.url().endsWith('/parent/me'))
    old.release()
    assert.equal((await (await delivered).json()).portraits.kept, true)
    await page.waitForTimeout(150)
    assert(await way.isHidden())
  }
  assert(await page.locator(block + ' [data-sign-out]').isVisible())
  await summary.click()
  await summary.press('Space')
  await page.locator(block + ' [data-account-out]').waitFor()
  assert.equal(await address.textContent(), '')
  assert(await way.isHidden())
  assert(await page.locator(block + ' [data-sign-out]').isHidden())
  assert.deepEqual(problems, [])
}

/** How a scenario's tab differs from the others'. */
const settings = { 'I04 without scripts': { javaScriptEnabled: false } }
const waits = (name) => /^(J3|B11|B06 J5|B03|I01|N1|N3|C2 one on|C3)/.test(name)
await runAll({ scenarios, waits, shots, file: 'portrait.mjs', lots: 5, longest: process.argv.includes('--slow') ? 260_000 : 100_000 }, async ({ browser, get }, name) => {
  const set = (query = '') => get(`/mock/portraits?${query}`)
  await get('/mock/questionnaire?reset=1')
  await set('reset=1')
  return reader({ browser, set, get }, settings[name])
})
