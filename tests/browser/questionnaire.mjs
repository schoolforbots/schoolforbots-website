// The parents' questionnaire in the computer's own Chrome (or Edge), against the mock school: what only a browser can
// show, above all that no parent ever sees another's answers, Back and Forward included.
//   PUBLIC_SCHOOL_API=http://localhost:4352 npm run build && npm run test:questionnaire
//   npm run test:questionnaire -- back             # only the scenarios with this in their name
//   npm run test:questionnaire -- --edge [back]    # in Edge
// Several scenarios run at a time, each lot in a browser of its own with a mock school of its own, since a fault set at
// a school is for everybody there. A browser can reach this computer and nothing else, and a mock school passes nothing
// on to a real one. Pictures go to shots/questionnaire/ (not in git).
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdir, readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { FORM } from '../../scripts/mock-questionnaire.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const args = process.argv.slice(2)
const channel = args.includes('--edge') ? 'msedge' : 'chrome'
const only = args.find((a) => !a.startsWith('--')) ?? ''
const shots = join(root, 'shots', 'questionnaire', channel, '/')
const JIA = 'jia@example.com'
const YI = 'yi@example.com'
const TEXT = '甲写的话，别人不能看到'

/* --- The site, and each lot's school and browser. --- */

/** Where the build looks for the school; each browser finds its own school there. */
const BUILT_FOR = 4352
const LOTS = 5

/** A mock school on a port the computer picks, so that it is never somebody else's. */
async function startSchool() {
  const child = spawn(process.execPath, [join(root, 'scripts/mock-school.mjs')], {
    env: { ...process.env, MOCK_PORT: '0', MOCK_HOST: '127.0.0.1', MOCK_UPSTREAM: 'http://127.0.0.1:9', MOCK_QUESTIONNAIRE: '', MOCK_QUESTIONNAIRE_FAULT: '', MOCK_MAINTENANCE: '' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  process.once('exit', () => child.kill())
  const said = await new Promise((up, down) => {
    child.stdout.once('data', (words) => up(String(words)))
    child.once('exit', () => down(new Error('the mock school did not start')))
  })
  const host = `127.0.0.1:${said.match(/localhost:(\d+)/)[1]}`
  const get = async (path) => (await fetch(`http://${host}${path}`)).json()
  return { host, get, set: (query = '') => get(`/mock/questionnaire?${query}`), stop: () => child.kill() }
}

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' }
const site = createServer(async (req, res) => {
  const path = normalize(new URL(req.url, 'http://localhost').pathname)
  const body = await readFile(join(root, 'dist', /[\\/]$/.test(path) ? `${path}index.html` : path)).catch(() => null)
  res.writeHead(body ? 200 : 404, { 'Content-Type': types[extname(path)] ?? (/[\\/]$/.test(path) ? types['.html'] : 'application/octet-stream') })
  res.end(body ?? '')
})
await new Promise((up) => site.listen(0, 'localhost', up))
const ORIGIN = `http://localhost:${site.address().port}`

const launch = (host) =>
  chromium.launch({
    channel,
    // Playwright turns off the cache behind Back and Forward; here it is the point.
    ignoreDefaultArgs: ['--disable-back-forward-cache'],
    args: [`--host-resolver-rules=MAP localhost:${BUILT_FOR} ${host}, MAP ${new URL(ORIGIN).host} ${new URL(ORIGIN).host}, MAP * ~NOTFOUND`],
  })

/** One reader's tab, and what they do in it. */
async function reader(place, { context: shared, ...options } = {}) {
  const { browser, set, get } = place
  const context = shared ?? (await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', ...options }))
  const page = await context.newPage()
  const hosts = new Set()
  const posts = []
  const problems = []
  context.on('request', (r) => {
    const { protocol, host, pathname } = new URL(r.url())
    if (protocol.startsWith('http')) hosts.add(host)
    if (pathname.endsWith('/submissions') && r.method() === 'POST') posts.push(r.postDataJSON())
  })
  page.on('pageerror', (e) => problems.push(String(e)))
  await page.addInitScript(() => addEventListener('pageshow', (e) => (window.kept = e.persisted)))
  const q = page.locator('[data-questionnaire]')
  const t = {
    page, context, q, hosts, posts, problems, set, get,
    count: async () => (await set()).submissions.length,
    another: () => reader(place),
    submit: q.locator('[data-submit]'),
    message: q.locator('[data-message]'),
    gate: q.locator('[data-gate]'),
    text: q.locator('textarea'),
    option: (label) => q.getByLabel(label, { exact: true }),
    open: async (path = '/questionnaire/') => void (await page.goto(ORIGIN + path)),
    ready: () => q.locator('form').waitFor(),
    /** The email, the code, and back to where the sign-in page was asked for. */
    async signIn(email, from = '/questionnaire/') {
      if (!page.url().includes('/login/')) await t.open(`/login/?next=${encodeURIComponent(from)}`)
      await page.locator('#login-email').fill(email)
      await page.locator('[data-email-form] button').click()
      await page.locator('#login-code').fill('123456')
      await page.locator('[data-code-form] button').click()
      // With nowhere to go back to, the sign-in page stays and says so.
      if (from === '' || from === '/') await page.locator('[data-step="done"]').waitFor()
      if (from === '/') await t.open('/')
      else if (from) await page.waitForURL(ORIGIN + from)
    },
    /** So many handed in before, from elsewhere, by the parent signed in here. */
    earlier: (n) =>
      page.evaluate(
        async ([school, n]) => {
          const at = `${school}/v1/parent/questionnaire`
          const { account, form } = await (await fetch(at, { credentials: 'include' })).json()
          for (let i = 0; i < n; i++) {
            const answers = { overall: 'neutral', favorite: null, problems: [], improve: null, more: `早先 ${i}` }
            const body = JSON.stringify({ account, version: form.version, key: crypto.randomUUID(), answers })
            await fetch(`${at}/submissions`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body })
          }
        },
        [`http://localhost:${BUILT_FOR}`, n],
      ),
    /** Until the school holds an answer back (the fault `held`). */
    async held() {
      for (let i = 0; i < 200; i++) {
        if ((await set()).held) return
        await new Promise((r) => setTimeout(r, 25))
      }
      assert.fail('nothing was held')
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
    /** Signed out: neither parent finds the answers; and a sign-in that runs out later still keeps them. */
    async leftNothing() {
      assert.equal(await t.stored(), null)
      for (const email of [JIA, YI]) {
        await t.signIn(email)
        await t.ready()
        await t.nowhere()
        assert(!(await t.option('满意').isChecked()))
        await t.signOut()
        await t.says('这份问卷请家长来填', t.gate)
      }
      assert.equal(await t.count(), 0)
      await t.start()
      await t.fill()
      await t.set('fault=submit:expired&times=1')
      await t.submit.click()
      await t.says('登录已经过期')
      await t.signIn(JIA)
      await t.ready()
      assert.equal(await t.text.inputValue(), TEXT)
    },
    /** The same parent's other tab, at the questionnaire. */
    async beside() {
      const u = await reader(place, { context })
      await u.open()
      await u.ready()
      return u
    },
    /** Back or forward; a page the browser kept does not load again, so only its coming is waited for. */
    back: () => page.goBack({ waitUntil: 'commit' }),
    forward: () => page.goForward({ waitUntil: 'commit' }),
    async start(email = JIA) {
      await t.signIn(email)
      await t.ready()
    },
    /** Out by the card in the top bar. */
    async signOut() {
      await page.locator('.wide-account summary').click()
      await page.locator('.wide-account [data-sign-out]').click()
    },
    async signedOut() {
      await page.locator('.wide-account [data-account-out]').waitFor()
    },
    async fill(overall = '满意', text = TEXT) {
      await t.option(overall).check()
      await t.text.fill(text)
    },
    says: (words, where = t.message) => where.getByText(words).waitFor({ timeout: 15_000 }),
    /** Not in the page anywhere, not even in a box out of sight. */
    async nowhere(words = TEXT) {
      const found = await page.evaluate((w) => document.documentElement.outerHTML.includes(w) || [...document.querySelectorAll('textarea')].some((b) => b.value.includes(w)), words)
      assert(!found, `the page still has: ${words}`)
    },
    async kept(expected = true) {
      assert.equal(await page.evaluate(() => window.kept), expected, 'whether the browser had kept the page as it was')
    },
    stored: () => page.evaluate(() => sessionStorage.getItem('sfb-questionnaire')),
    async shot(name) {
      await page.screenshot({ path: `${shots}${name}.png`, fullPage: true })
    },
  }
  return t
}

/** Milliseconds `work` takes. */
const timed = async (work) => {
  const from = Date.now()
  await work()
  return Date.now() - from
}

/* --- What is checked. --- */

const scenarios = {
  async 'A01 signed out, then back here signed in'(t) {
    await t.open()
    await t.says('这份问卷请家长来填', t.gate)
    for (const q of FORM.questions) await t.nowhere(q.title)
    assert.equal(await t.q.locator('input, textarea').count(), 0)
    await t.shot('signed-out')
    await t.gate.getByRole('link', { name: '家长登录' }).click()
    await t.page.waitForURL('**/login/**')
    await t.signIn(JIA)
    await t.ready()
  },

  async 'B01 B02 the ways in, at each width'(t) {
    const ways = t.page.locator('[data-account-questionnaire], [data-questionnaire-link]')
    const none = async () => {
      for (const w of await ways.all()) assert(await w.isHidden(), 'no way in when nobody is signed in')
    }
    await t.open('/login/')
    await t.page.locator('.wide-account [data-account-out]').waitFor()
    await none()
    // Signing in on the page itself: the top bar follows without a reload.
    await t.signIn(JIA, '')
    await t.page.locator('[data-step="done"] [data-questionnaire-link]').waitFor()
    await t.page.locator('.wide-account summary').click()
    await t.page.locator('.wide-account [data-account-questionnaire]').waitFor()
    await t.shot('login-signed-in')
    await t.page.locator('.wide-account summary').click()
    // And out again.
    await t.page.locator('[data-step="done"] [data-sign-out]').click()
    await t.signedOut()
    await none()
    await t.signIn(JIA, '')
    await t.page.locator('[data-step="done"] [data-questionnaire-link]').click()
    await t.page.waitForURL('**/questionnaire/')
    await t.open('/')
    await t.page.locator('.wide-account summary').click()
    await t.page.locator('.wide-account [data-account-questionnaire]').click()
    await t.page.waitForURL('**/questionnaire/')
    await t.page.setViewportSize({ width: 390, height: 844 })
    await t.open('/')
    await t.page.locator('summary', { hasText: '菜单' }).click()
    await t.page.locator('.line-account [data-account-questionnaire]').click()
    await t.page.waitForURL('**/questionnaire/')
    assert.equal(await t.page.locator('dialog[open]').count(), 0)
  },

  async 'C01 the words, in their order'(t) {
    await t.start()
    const words = (await t.q.locator('form').innerText()).replace(/\s+/g, '')
    let at = 0
    const next = (w) => {
      const found = words.indexOf(w.replace(/\s+/g, ''), at)
      assert(found >= at, `in its place: ${w}`)
      at = found + 1
    }
    FORM.intro.forEach(next)
    for (const q of FORM.questions) {
      next(q.title)
      next(q.required ? '必填' : '选填')
      if (q.hint) next(q.hint)
      q.options?.forEach((o) => next(o.label))
    }
    await t.shot('first-time')
  },

  async 'C02 C06 D03 two presses, received, and no second submit button'(t) {
    await t.start()
    await t.option('很满意').check()
    await t.submit.click()
    await t.says('学校已经收到这份问卷')
    assert(await t.submit.isHidden())
    await t.shot('received')
    const { submissions } = await t.set()
    assert.deepEqual(submissions.map((s) => s.answers), [{ overall: 'very_satisfied', favorite: null, problems: [], improve: null, more: null }])
    // Not changed, handed in again after a reload: a new one.
    await t.page.reload()
    await t.ready()
    await t.submit.click()
    await t.says('学校已经收到这份问卷')
    assert.equal(await t.count(), 2)
    assert.notEqual(t.posts[0].key, t.posts[1].key)
    assert.deepEqual([...t.hosts].sort(), [new URL(ORIGIN).host, `localhost:${BUILT_FOR}`].sort(), 'only the site and the school (H03)')
  },

  async 'C03 the first question first'(t) {
    await t.start()
    await t.option('上课').check()
    await t.text.fill(TEXT)
    await t.submit.click()
    await t.says('这一题要先选一个', t.q.locator('fieldset').first())
    assert(await t.option('很满意').evaluate((e) => e === document.activeElement), 'the focus is on the first question')
    assert(await t.option('上课').isChecked())
    assert.equal(await t.text.inputValue(), TEXT)
    assert.equal(t.posts.length, 0)
    await t.shot('missing')
  },

  async 'C04 C09 options that exclude, and clearing'(t) {
    await t.start()
    await t.option('模型花费太高').check()
    await t.option('其他问题').check()
    await t.option('没遇到过问题').check()
    assert(!(await t.option('模型花费太高').isChecked()) && !(await t.option('其他问题').isChecked()))
    await t.option('不知道怎么设置').check()
    assert(!(await t.option('没遇到过问题').isChecked()))
    await t.option('满意').check()
    await t.option('美术社').check()
    await t.option('课外活动').check()
    await t.submit.click()
    await t.says('学校已经收到')
    await t.page.reload()
    await t.ready()
    assert(await t.option('美术社').isChecked())
    // By keyboard, from the answers brought back.
    const clear = t.q.getByRole('button', { name: '清除：孩子最喜欢学校里的哪一项？' })
    await clear.focus()
    await t.page.keyboard.press('Enter')
    assert(!(await t.option('美术社').isChecked()) && (await clear.isHidden()))
    assert(await t.option('上课').evaluate((e) => e === document.activeElement))
    await t.q.getByRole('button', { name: '清除：最希望学校先改进哪一方面？' }).click()
    await t.submit.click()
    await t.says('学校已经收到')
    const last = (await t.set()).submissions.at(-1).answers
    assert.deepEqual([last.favorite, last.improve, last.problems], [null, null, ['settings']])
  },

  async 'C05 J6 how much is written'(t) {
    await t.start()
    await t.option('满意').check()
    const refusedWith = async (text, says) => {
      const before = t.posts.length
      await t.text.fill(text)
      await t.submit.click()
      await t.says(says, t.q.locator('.ui-text-field'))
      assert.equal(await t.text.inputValue(), text, 'nothing cut off')
      assert.equal(t.posts.length, before)
    }
    await refusedWith('字'.repeat(501), '现在超了 1 字')
    await t.q.getByText('已填 501 / 500 字，超了 1 字').waitFor()
    await t.shot('too-long')
    // 400 characters to look at, more than 5000 code points.
    await refusedWith(`e${'\u0301'.repeat(13)}`.repeat(400), '这段文字太长')
    for (const text of ['字'.repeat(500), `${'字'.repeat(250)}\n${'字'.repeat(249)}`, '😀'.repeat(250), '<b>测试</b>"\'<script>alert(1)</script>']) {
      await t.text.fill(text)
      await t.submit.click()
      await t.says('学校已经收到')
      assert.equal((await t.set()).submissions.at(-1).answers.more, text)
      await t.page.reload()
      await t.ready()
      assert.equal(await t.text.inputValue(), text)
    }
    await t.text.fill(' \n  ')
    await t.submit.click()
    await t.says('学校已经收到')
    assert.equal((await t.set()).submissions.at(-1).answers.more, null)
  },

  async 'D01 the last answers, in another browser too'(t) {
    await t.start()
    await t.option('一般').check()
    await t.option('足球社').check()
    await t.option('模型花费太高').check()
    await t.option('连接的稳定').check()
    await t.text.fill(TEXT)
    await t.submit.click()
    await t.says('学校已经收到')
    const other = await t.another()
    await other.start(JIA.toUpperCase())
    for (const label of ['一般', '足球社', '模型花费太高', '连接的稳定']) assert(await other.option(label).isChecked(), label)
    assert.equal(await other.text.inputValue(), TEXT)
    const [month, day] = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric' }).format(new Date()).split('/')
    await other.q.getByText(`${month}月${day}日交的`).waitFor()
    await other.shot('last-answers')
    await other.context.close()
  },

  async 'D04 pressed five times'(t) {
    await t.start()
    await t.option('满意').check()
    await t.submit.evaluate((b) => [1, 2, 3, 4, 5].forEach(() => b.click()))
    await t.says('学校已经收到')
    assert.equal(await t.count(), 1)
    assert.equal(t.posts.length, 1)
  },

  async 'D05 E02 the answer lost, then again'(t) {
    await t.start()
    await t.fill()
    await t.set('fault=submit:lost&times=1')
    const took = await timed(async () => {
      await t.submit.click()
      await t.says('没有收到学校的答复')
    })
    assert(took < 15_000, `${took} ms`)
    assert.equal(await t.text.inputValue(), TEXT)
    assert.equal(await t.count(), 1)
    await t.shot('no-answer')
    await t.submit.click()
    await t.says('学校已经收到')
    assert.equal(await t.count(), 1, 'the same answers are the same one')
  },

  async 'J2 changed, and changed back: each a new one'(t) {
    await t.start()
    await t.fill()
    await t.set('fault=submit:lost&times=2')
    await t.submit.click()
    await t.says('没有收到学校的答复')
    await t.option('一般').check()
    await t.submit.click()
    await t.message.getByText('没有收到').waitFor({ state: 'detached' })
    await t.says('没有收到学校的答复')
    await t.option('满意').check()
    await t.submit.click()
    await t.says('学校已经收到')
    assert.equal(await t.count(), 3)
    assert.equal(new Set(t.posts.map((p) => p.key)).size, 3)
  },

  async 'D06 E02 E05 every refusal keeps the answers'(t) {
    await t.start()
    await t.fill()
    for (const [fault, says] of [
      ['questionnaire_daily_limit', '今天交得太多了'],
      ['rate_limited', '请求太频繁了'],
      ['internal_error', '没有收到学校的答复'],
      ['cut', '没有收到学校的答复'],
      ['questionnaire_closed', '问卷已经关闭'],
      ['questionnaire_outdated', '学校换了题目'],
      ['questionnaire_key_reused', '请再点一次'],
      ['questionnaire_invalid', '学校没有接受这份问卷'],
      ['forbidden_origin', '这个网址不能交问卷'],
    ]) {
      await t.set(`fault=submit:${fault}`)
      await t.submit.click()
      await t.says(says)
      if (fault === 'rate_limited') assert(!(await t.message.innerText()).includes('今天'))
      assert.equal(await t.text.inputValue(), TEXT, fault)
      assert(await t.option('满意').isChecked(), fault)
      assert(!(await t.message.innerText()).includes('学校已经收到'), fault)
      assert.equal(await t.stored(), null, 'put aside only when the sign-in has run out')
    }
    assert.equal(await t.count(), 0)
    const used = t.posts.at(-1).key
    await t.set('fault=none')
    await t.submit.click()
    await t.says('学校已经收到')
    assert.equal(t.posts.at(-1).key, used)
    assert.notEqual(t.posts[6].key, t.posts[7].key, 'a new key after questionnaire_key_reused')
  },

  async 'D06 the tenth of a day, not the eleventh, with two tabs at once'(t) {
    await t.start()
    await t.earlier(9)
    const other = await t.beside()
    for (const u of [t, other]) await u.fill('一般', u === t ? '这一页' : '那一页')
    await Promise.all([t.submit.click(), other.submit.click()])
    const tooMany = []
    for (const u of [t, other]) {
      await u.says(/学校已经收到|今天交得太多了.*请明天再来/)
      if ((await u.message.innerText()).includes('今天')) tooMany.push(u)
    }
    assert.equal(tooMany.length, 1)
    assert.equal(await tooMany[0].text.inputValue(), tooMany[0] === t ? '这一页' : '那一页')
    assert.equal(await t.count(), 10)
  },

  async 'D07 two tabs, two answers'(t) {
    await t.start()
    const other = await t.beside()
    await t.fill('满意', '先交的')
    await other.fill('一般', '后交的')
    for (const u of [t, other]) {
      await u.submit.click()
      await u.says('学校已经收到')
    }
    assert.deepEqual((await t.set()).submissions.map((s) => s.answers.more), ['先交的', '后交的'])
    await t.page.reload()
    await t.ready()
    assert.equal(await t.text.inputValue(), '后交的')
    assert(await t.option('一般').isChecked())
  },

  async 'E01 the school out of reach'(t) {
    await t.signIn(JIA, '/')
    for (const [fault, most] of [['me:cut', 5000], ['me:hang', 7000], ['read:hang', 7000]]) {
      await t.set(`fault=${fault}`)
      const took = await timed(async () => {
        await t.open()
        await t.says('暂时连不上学校', t.gate)
      })
      assert(took < most, `${fault}: ${took} ms`)
      const words = await t.gate.innerText()
      assert(!/没有开放|登录/.test(words), words)
    }
    await t.shot('unreachable')
    await t.set('fault=none')
    await t.gate.getByRole('button', { name: '重试' }).click()
    await t.ready()
    await t.set('fault=read:rate_limited')
    await t.open()
    await t.says('请求太频繁了', t.gate)
  },

  async 'E03 signed in again after it ran out: the same parent'(t) {
    await t.start()
    await t.option('美术社').check()
    await t.option('其他问题').check()
    await t.fill()
    await t.set('fault=submit:expired&times=1')
    await t.submit.click()
    await t.says('登录已经过期')
    await t.signedOut()
    await t.shot('expired')
    // Written after the sign-in ran out: kept as well.
    await t.text.fill(`${TEXT}，又补一句`)
    await t.message.getByRole('link', { name: '家长登录' }).click()
    await t.page.waitForURL('**/login/**')
    await t.signIn(JIA)
    await t.ready()
    await t.q.getByText('还没有交').waitFor()
    assert.equal(await t.text.inputValue(), `${TEXT}，又补一句`)
    for (const label of ['满意', '美术社', '其他问题']) assert(await t.option(label).isChecked(), label)
    assert.equal(await t.count(), 0, 'not handed in by itself')
    assert.equal(await t.stored(), null)
    await t.shot('found-again')
    await t.submit.click()
    await t.says('学校已经收到')
    assert.equal(await t.count(), 1)
  },

  async 'E03 signed in again after it ran out: another parent'(t) {
    await t.start()
    await t.fill()
    await t.set('fault=submit:expired&times=1')
    await t.submit.click()
    await t.says('登录已经过期')
    await t.message.getByRole('link', { name: '家长登录' }).click()
    await t.page.waitForURL('**/login/**')
    await t.signIn(YI)
    await t.ready()
    await t.nowhere()
    assert(!(await t.option('满意').isChecked()))
    assert.equal(await t.stored(), null)
    // Nor by going back past the sign-in, and forward.
    for (const go of ['back', 'back', 'forward', 'forward']) {
      await t[go]()
      await t.nowhere()
      if (t.page.url().endsWith('/questionnaire/')) await t.ready()
      await t.nowhere()
    }
  },

  async 'E03 changed while waiting, then the sign-in ran out'(t) {
    await t.start()
    await t.fill()
    // The school has it; its answer is lost.
    await t.set('fault=submit:lost&times=1')
    await t.submit.click()
    await t.says('没有收到学校的答复')
    // Again, and changed while the school takes its time to say that the sign-in has run out.
    await t.page.route('**/submissions', async (route) => {
      await new Promise((r) => setTimeout(r, 700))
      await route.continue()
    })
    await t.set('fault=submit:expired&times=1')
    await t.submit.click()
    await t.text.fill('等的时候改过')
    await t.says('登录已经过期')
    await t.page.unroute('**/submissions')
    await t.message.getByRole('link', { name: '家长登录' }).click()
    await t.page.waitForURL('**/login/**')
    await t.signIn(JIA)
    await t.ready()
    assert.equal(await t.text.inputValue(), '等的时候改过')
    await t.submit.click()
    await t.says('学校已经收到')
    const { submissions } = await t.set()
    assert.deepEqual(submissions.map((s) => s.answers.more), [TEXT, '等的时候改过'])
  },

  async 'E03 not changed, after its answer was lost and the sign-in ran out'(t) {
    await t.start()
    await t.fill()
    await t.set('fault=submit:lost&times=1')
    await t.submit.click()
    await t.says('没有收到学校的答复')
    await t.set('fault=submit:expired&times=1')
    await t.submit.click()
    await t.says('登录已经过期')
    await t.message.getByRole('link', { name: '家长登录' }).click()
    await t.page.waitForURL('**/login/**')
    await t.signIn(JIA)
    await t.ready()
    await t.submit.click()
    await t.says('学校已经收到')
    assert.equal(await t.count(), 1, 'the school had it already')
  },

  async 'E03 a browser that keeps nothing'(t) {
    await t.page.addInitScript(() => Object.defineProperty(window, 'sessionStorage', { get() { throw new DOMException('blocked', 'SecurityError') } }))
    await t.start()
    await t.fill()
    await t.set('fault=submit:expired&times=1')
    await t.submit.click()
    await t.says('这个浏览器不让网站存东西')
    const [tab] = await Promise.all([t.context.waitForEvent('page'), t.message.getByRole('link', { name: '家长登录' }).click()])
    await tab.locator('#login-email').fill(JIA)
    await tab.locator('[data-email-form] button').click()
    await tab.locator('#login-code').fill('123456')
    await tab.locator('[data-code-form] button').click()
    await tab.waitForURL('**/questionnaire/')
    await t.submit.click()
    await t.says('学校已经收到')
    assert.equal((await t.set()).submissions[0].answers.more, TEXT)
  },

  async 'E04 A05 signed out: nothing left for anyone'(t) {
    await t.start()
    await t.fill()
    await t.signOut()
    await t.says('这份问卷请家长来填', t.gate)
    await t.nowhere()
    for (const email of [JIA, YI]) {
      await t.signIn(email)
      await t.ready()
      await t.nowhere()
      assert(!(await t.option('满意').isChecked()))
      await t.signOut()
      await t.says('这份问卷请家长来填', t.gate)
    }
  },

  async 'E04 answers put aside go with signing out, from the sign-in page too'(t) {
    await t.start()
    await t.fill()
    await t.set('fault=submit:expired&times=1')
    await t.submit.click()
    await t.says('登录已经过期')
    assert.notEqual(await t.stored(), null)
    await t.signIn(JIA, '/')
    assert.notEqual(await t.stored(), null)
    await t.open('/login/')
    await t.set('fault=logout:lost&times=1')
    await t.page.locator('[data-step="done"] [data-sign-out]').click()
    assert.equal(await t.stored(), null, 'at once, before the school answers')
    await t.page.getByText('可能还没退出，请再点一次').waitFor()
    await t.page.locator('[data-step="done"] [data-sign-out]').click()
    await t.page.getByText('已经退出。').waitFor()
    await t.open('/login/?next=%2Fquestionnaire%2F')
    await t.signIn(JIA)
    await t.ready()
    await t.nowhere()
  },

  async 'E04 handing in while signing out has no answer yet'(t) {
    await t.start()
    await t.fill()
    await t.set('fault=logout:held&times=1')
    await t.signOut()
    await t.held()
    await t.submit.click()
    await t.says('登录已经过期')
    await t.set('release=1')
    await t.says('这份问卷请家长来填', t.gate)
    await t.leftNothing()
  },

  async 'E04 signing out while handing in, refused before the page has loaded again'(t) {
    await t.start()
    await t.fill()
    const refuse = await t.stop('**/submissions')
    const load = await t.stop(`${ORIGIN}/questionnaire/`)
    await t.submit.click()
    await refuse.asked
    // The click itself waits for the page to have loaded again.
    const leaving = t.signOut()
    // Signed out, and the page on its way again: only now does the school get the answers, and refuse them.
    await load.asked
    const refused = t.page.waitForResponse((r) => r.url().endsWith('/submissions') && r.status() === 401)
    refuse.go()
    await (await refused).finished()
    await new Promise((r) => setTimeout(r, 300))
    load.go()
    await leaving
    await t.says('这份问卷请家长来填', t.gate)
    await t.leftNothing()
  },

  async 'J1 back, forward and reload, the same parent'(t) {
    await t.start()
    await t.fill()
    await t.submit.click()
    await t.says('学校已经收到')
    await t.page.reload()
    await t.ready()
    await t.text.fill('没交的')
    await t.page.reload()
    await t.ready()
    assert.equal(await t.text.inputValue(), TEXT)
    await t.text.fill('没交的')
    await t.page.locator('header a[href="/wall/"], header a[href="/docs/notices/"]').first().evaluate((a) => a.click())
    await t.page.waitForURL((u) => !u.pathname.startsWith('/questionnaire'))
    await t.back()
    await t.ready()
    await t.kept()
    assert.equal(await t.text.inputValue(), TEXT, 'what was handed in last')
    await t.forward()
    await t.back()
    await t.ready()
    assert.equal(await t.text.inputValue(), TEXT)
    await t.submit.click()
    await t.says('学校已经收到')
  },

  async 'A05 J1 back and forward after another parent signed in'(t) {
    await t.start()
    await t.fill()
    await t.submit.click()
    await t.says('学校已经收到')
    await t.page.reload()
    await t.ready()
    assert.equal(await t.text.inputValue(), TEXT)
    // Out on the sign-in page, and another parent in; the questionnaire is behind it, kept by the browser.
    await t.open('/login/')
    await t.page.locator('[data-step="done"] [data-sign-out]').click()
    await t.page.getByText('已经退出。').waitFor()
    await t.signIn(YI, '')
    await t.page.locator('[data-step="done"]').waitFor()
    // From the very first moment the page is there again.
    await t.back()
    await t.nowhere()
    await t.ready()
    await t.kept()
    await t.nowhere()
    assert(!(await t.option('满意').isChecked()))
    await t.page.locator('.wide-account summary').click()
    await t.page.locator('.wide-account').getByText(YI).waitFor()
    await t.forward()
    await t.back()
    await t.nowhere()
    await t.ready()
    await t.nowhere()
  },

  async 'J1 back to a page left before it heard who was signed in'(t) {
    for (const answered of ['while away', 'once back']) {
      await t.signIn(JIA, '/')
      await t.set('fault=me:held&times=1')
      await t.open()
      await t.held()
      await t.open('/login/')
      await t.page.locator('[data-step="done"] [data-sign-out]').click()
      await t.page.getByText('已经退出。').waitFor()
      await t.signIn(YI, '')
      await t.page.locator('[data-step="done"]').waitFor()
      if (answered === 'while away') await t.set('release=1')
      await t.back()
      await t.kept()
      const email = t.page.locator('.wide-account [data-account-email]')
      assert.notEqual(await email.textContent(), JIA, answered)
      if (answered === 'once back') await t.set('release=1')
      await t.ready()
      await t.page.waitForTimeout(300)
      assert.equal(await email.textContent(), YI, answered)
      await t.signOut()
      await t.signedOut()
    }
  },

  async 'J1 the address goes from the top bar as the page is left'(t) {
    const emails = async () => (await t.page.locator('[data-account-email], [data-signed-in]').allTextContents()).join(' ')
    for (const path of ['/questionnaire/', '/login/', '/wall/']) {
      await t.signIn(JIA, '/')
      await t.open(path)
      await t.page.waitForFunction((e) => document.querySelector('.wide-account [data-account-email]').textContent === e, JIA)
      await t.open(path === '/login/' ? '/login/?next=%2F' : '/login/')
      await t.page.locator('[data-step="done"] [data-sign-out]').click()
      await t.page.getByText('已经退出。').waitFor()
      await t.signIn(YI, '')
      await t.page.locator('[data-step="done"]').waitFor()
      // Who is signed in now is not known yet: nobody is named.
      await t.set('fault=me:held&times=1')
      await t.back()
      await t.held()
      await t.kept()
      assert(!(await emails()).includes(JIA), path)
      await t.set('release=1')
      await t.page.waitForFunction((e) => document.querySelector('.wide-account [data-account-email]').textContent === e, YI)
      assert(!(await emails()).includes(JIA), path)
      await t.signOut()
      await t.signedOut()
    }
  },

  async 'A05 another parent in another tab'(t) {
    await t.start()
    await t.fill()
    const tab = await t.context.newPage()
    await tab.goto(`${ORIGIN}/login/`)
    await tab.locator('[data-step="done"] [data-sign-out]').click()
    await tab.locator('#login-email').fill(YI)
    await tab.locator('[data-email-form] button').click()
    await tab.locator('#login-code').fill('123456')
    await tab.locator('[data-code-form] button').click()
    await tab.locator('[data-step="done"]').waitFor()
    await t.submit.click()
    await t.says('登录的是另一位家长', t.gate)
    await t.nowhere()
    assert.equal(await t.count(), 0)
    await t.gate.getByRole('button', { name: '刷新问卷' }).click()
    await t.ready()
    await t.nowhere()
  },

  async 'J4 signing out refused'(t) {
    await t.signIn(JIA, '/')
    await t.set('fault=logout:rate_limited')
    await t.signOut()
    await t.page.locator('.wide-account').getByText('没有退出成功').waitFor()
    await t.open('/login/')
    await t.page.locator('[data-step="done"] [data-sign-out]').click()
    await t.page.locator('[data-message]').getByText('没有退出成功').waitFor()
  },

  async 'E05 E06 E08 closed, open again, and a school before it'(t) {
    await t.start()
    await t.fill()
    await t.submit.click()
    await t.says('学校已经收到')
    for (const state of ['closed', 'old']) {
      await t.set(`school=${state}`)
      for (const signedIn of [true, false]) {
        const u = signedIn ? t : await t.another()
        await u.open()
        await u.says('问卷现在没有开放', u.gate)
        assert.equal(await u.q.locator('input, textarea').count(), 0)
        if (signedIn) {
          await u.page.locator('.wide-account summary').click()
          await u.page.locator('.wide-account [data-account-replays]').waitFor()
          assert(await u.page.locator('.wide-account [data-account-questionnaire]').isHidden())
          await u.shot(state)
          await u.open('/login/')
          await u.page.locator('[data-step="done"]').waitFor()
          assert(await u.page.locator('[data-questionnaire-link]').isHidden())
        } else await u.context.close()
      }
    }
    // Everything else as before, at a school before it.
    await t.open('/replays/')
    await t.page.locator('[data-items] a').first().waitFor()
    await t.open('/poetry/')
    const like = t.page.locator('button[aria-pressed]').first()
    const was = await like.getAttribute('aria-pressed')
    await like.click()
    await t.page.waitForFunction(([b, w]) => b.getAttribute('aria-pressed') !== w, [await like.elementHandle(), was])
    await t.set('school=open')
    await t.open()
    await t.ready()
    assert.equal(await t.text.inputValue(), TEXT)
  },

  async 'I01 no width too narrow, by day and at night'(t) {
    const long = 'a-very-long-address-that-goes-on-and-on-and-on-0123456789@example.com'
    await t.start(long)
    await t.fill('满意', `${TEXT}\n${'x'.repeat(120)}`)
    await t.option('美术社').check()
    for (const colorScheme of ['light', 'dark']) {
      await t.page.emulateMedia({ colorScheme })
      for (const width of [320, 390, 768, 1440]) {
        await t.page.setViewportSize({ width, height: 900 })
        const wrong = await t.page.evaluate(() => {
          const out = []
          if (document.documentElement.scrollWidth > innerWidth) out.push('the page scrolls sideways')
          const parts = [...document.querySelectorAll('[data-questionnaire] :is(label, legend, p, button, textarea, input)')].filter((e) => e.getClientRects().length)
          for (const e of parts) {
            const r = e.getBoundingClientRect()
            if (r.left < 0 || r.right > innerWidth + 0.5) out.push(`outside: ${e.outerHTML.slice(0, 80)}`)
            if (e.tagName !== 'TEXTAREA' && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') out.push(`cut: ${e.outerHTML.slice(0, 80)}`)
          }
          const rows = [...document.querySelectorAll('.ui-choices__option')].map((e) => e.getBoundingClientRect())
          rows.forEach((a, i) => {
            if (a.height < 43.5) out.push('an option too low to touch')
            for (const b of rows.slice(i + 1)) if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push('options overlap')
          })
          return out
        })
        assert.deepEqual(wrong, [], `${width} ${colorScheme}`)
        for (const label of ['很满意', '没遇到过问题', '没有特别想改的', '满意']) await t.q.locator('label', { hasText: new RegExp(`^${label}$`) }).click()
        await t.shot(`form-${width}-${colorScheme}`)
      }
    }
    // The long address, in the menu and on the sign-in page.
    await t.page.setViewportSize({ width: 320, height: 800 })
    await t.page.emulateMedia({ colorScheme: 'light' })
    const wide = () => t.page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    await t.page.locator('summary', { hasText: '菜单' }).click()
    await t.page.locator('.line-account [data-account-email]').getByText(long).waitFor()
    assert(await wide() <= 0)
    await t.page.locator('.line-account').scrollIntoViewIfNeeded()
    await t.page.screenshot({ path: `${shots}menu-320.png` })
    await t.open('/login/')
    await t.page.locator('[data-step="done"]').waitFor()
    assert(await wide() <= 0)
    const out = await t.page.locator('[data-signed-in]').evaluate((e) => e.scrollWidth - e.clientWidth)
    assert(out <= 0, 'the address is inside its card')
    await t.shot('login-320')
  },

  async 'I02 by keyboard alone, and what a screen reader hears'(t) {
    await t.start()
    await t.page.locator('h1').click()
    const press = (key, times = 1) => Array.from({ length: times }).reduce((p) => p.then(() => t.page.keyboard.press(key)), Promise.resolve())
    const at = (label) => t.option(label).evaluate((e) => e === document.activeElement)
    while (!(await at('很满意'))) await press('Tab')
    const ring = await t.q.locator('.ui-choices__option').first().evaluate((e) => getComputedStyle(e).outlineStyle)
    assert.equal(ring, 'solid', 'the focus can be seen')
    await press('Space')
    await press('ArrowDown')
    assert(await t.option('满意').isChecked())
    await press('Tab')
    await press('Space')
    assert(await t.option('上课').isChecked())
    await press('Tab')
    while (!(await at('安装或报名不顺利'))) await press('Tab')
    await press('Space')
    await press('Tab', 2)
    await press('Space')
    await press('Tab', 6)
    await press('Space')
    assert(await t.option('上课的内容').isChecked())
    while (!(await t.text.evaluate((e) => e === document.activeElement))) await press('Tab')
    await t.page.keyboard.type('hello')
    await press('Tab')
    await press('Enter')
    await t.says('学校已经收到')
    assert.deepEqual((await t.set()).submissions[0].answers, { overall: 'satisfied', favorite: 'class', problems: ['setup', 'missed'], improve: 'lessons', more: 'hello' })

    await t.page.reload()
    await t.ready()
    const cdp = await t.context.newCDPSession(t.page)
    const { nodes } = await cdp.send('Accessibility.getFullAXTree')
    const byId = new Map(nodes.map((n) => [n.nodeId, n]))
    const group = (n) => {
      for (let p = byId.get(n.parentId); p; p = byId.get(p.parentId)) if (p.role?.value === 'group') return p.name?.value ?? ''
      return ''
    }
    for (const q of FORM.questions.filter((x) => x.options)) {
      for (const o of q.options) {
        const node = nodes.find((n) => ['radio', 'checkbox'].includes(n.role?.value) && n.name?.value === o.label && group(n).includes(q.title))
        assert(node, `${q.title} ${o.label}`)
      }
    }
    assert(nodes.some((n) => n.role?.value === 'textbox' && n.name?.value.includes('还有什么想告诉学校的？')))
    assert.equal(await t.message.getAttribute('role'), 'status')
    assert.equal(await t.q.locator('fieldset [role="alert"]').count(), 4)
  },

  async 'I03 contrast'(t) {
    await t.start()
    await t.option('满意').check()
    await t.text.fill('字'.repeat(501))
    await t.submit.click()
    for (const colorScheme of ['light', 'dark']) {
      await t.page.emulateMedia({ colorScheme })
      const low = await t.page.evaluate(() => {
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
        const walker = document.createTreeWalker(document.querySelector('[data-questionnaire]'), NodeFilter.SHOW_TEXT)
        while (walker.nextNode()) {
          const e = walker.currentNode.parentElement
          if (!walker.currentNode.data.trim() || !e.getClientRects().length) continue
          const under = grounds(e)
          const r = ratio(rgb(...under, getComputedStyle(e).color), rgb(...under))
          if (r < 4.5) out.push(`${r.toFixed(2)} ${walker.currentNode.data.trim().slice(0, 20)}`)
        }
        const box = document.querySelector('textarea')
        for (const under of [grounds(box), grounds(box.parentElement)]) {
          const r = ratio(rgb(getComputedStyle(box).borderTopColor), rgb(...under))
          if (r < 3) out.push(`${r.toFixed(2)} the box's edge`)
        }
        return out
      })
      assert.deepEqual(low, [], colorScheme)
    }
  },

  async 'the maintenance banner here goes by the calendar alone'(t) {
    // The calendar out of reach: every other page asks the status file, this one does not.
    const asked = []
    t.context.on('request', (r) => r.url().includes('status.schoolforbots.org') && asked.push(r.frame().url()))
    await t.page.route('**/v1/school-calendar', (route) => route.abort())
    await t.start()
    await t.page.waitForTimeout(500)
    const here = () => asked.filter((u) => u.includes('/questionnaire/')).length
    assert.equal(here(), 0)
    await t.open('/wall/')
    await t.page.waitForTimeout(500)
    assert(asked.length > 0, 'another page still does')
    // The calendar saying maintenance: shown here as well.
    await t.page.unroute('**/v1/school-calendar')
    const calendar = { ...(await t.get('/v1/school-calendar')), maintenance: { message: '学校在升级。', since: new Date(Date.now() - 60_000).toISOString(), expectedBackAt: null } }
    await t.page.route('**/v1/school-calendar', (route) => route.fulfill({ json: calendar, headers: { 'Access-Control-Allow-Origin': '*' } }))
    await t.page.evaluate(() => sessionStorage.clear())
    await t.open()
    await t.page.locator('[data-maintenance-banner]').waitFor()
    assert.equal(here(), 0)
  },
}

/** How a scenario's tab differs from the others'. */
const settings = { 'I04 without scripts': { javaScriptEnabled: false } }
scenarios['I04 without scripts'] = async (t) => {
  await t.open()
  assert(await t.q.locator('noscript p', { hasText: '请打开脚本后再来填' }).isVisible())
  assert(await t.q.locator('.ui-skeleton').isHidden())
  await t.shot('no-script')
}

// No answer to handing in, and then the questionnaire closes, or the day's ten are full: the same answers again are
// received if the school has them; anything else is refused, and stays on the page.
for (const [why, says] of [['closed', '问卷已经关闭'], ['full', '今天交得太多了']]) {
  for (const [what, fault, change] of [['the school has it', 'lost', false], ['changed since', 'lost', true], ['the school has not', 'hang', false]]) {
    scenarios[`J3 ${why}, ${what}`] = async (t) => {
      await t.start()
      if (why === 'full') await t.earlier(9)
      await t.fill()
      await t.set(`fault=submit:${fault}&times=1`)
      await t.submit.click()
      await t.says('没有收到学校的答复')
      if (why === 'closed') await t.set('school=closed')
      else if (fault === 'hang') await t.earlier(1)
      const had = await t.count()
      assert.equal(had, (why === 'full' ? 9 : 0) + (why === 'full' || fault === 'lost' ? 1 : 0))
      if (change) await t.option('一般').check()
      await t.submit.click()
      await t.says(fault === 'lost' && !change ? '学校已经收到' : says)
      assert.equal(await t.text.inputValue(), TEXT)
      assert.equal(await t.count(), had)
    }
  }
}

// Signing out without an answer: [what becomes of the request, what handing in does then].
for (const [fault, then] of [['lost', '登录已经过期'], ['hang', '学校已经收到']]) {
  for (const again of [true, false]) {
    scenarios[`J4 signing out ${fault}, then ${again ? 'again' : 'handing in'}`] = async (t) => {
      await t.start()
      await t.fill()
      await t.set(`fault=logout:${fault}&times=1`)
      await t.signOut()
      const card = t.page.locator('.wide-account')
      await card.getByText('可能还没退出，请再点一次').waitFor({ timeout: 15_000 })
      assert.equal(await t.text.inputValue(), TEXT)
      if (!again) {
        await t.submit.click()
        await t.says(then)
        if (fault === 'hang') return
        // The school did sign out, but its word was lost: a sign-in that ran out, as far as the page can tell.
        await t.signIn(JIA)
        await t.ready()
        assert.equal(await t.text.inputValue(), TEXT)
        assert(await t.option('满意').isChecked())
        return assert.equal(await t.count(), 0, 'not handed in by itself')
      }
      if (fault === 'lost') await t.shot('sign-out-no-answer')
      await card.locator('[data-sign-out]').click()
      await t.says('这份问卷请家长来填', t.gate)
      await t.signIn(YI)
      await t.ready()
      await t.nowhere()
    }
  }
}

await mkdir(shots, { recursive: true })
let failed = 0
const names = Object.keys(scenarios).filter((n) => n.includes(only))
// Those that wait out the site's five seconds first, so that none of them is left for the end.
const waits = (name) => Number(/^(E01|D05|J2|J3|J4 .* then|E03 (changed|not)|E04 answers)/.test(name))
const waiting = names.toSorted((a, b) => waits(b) - waits(a))
const began = Date.now()

async function lot(number) {
  const { host, get, set, stop } = await startSchool()
  const browser = await launch(host)
  if (number === 0) console.log(`${channel} ${browser.version()}`)
  while (waiting.length) {
    const name = waiting.shift()
    await set('reset=1')
    const t = await reader({ browser, set, get }, settings[name])
    t.page.setDefaultTimeout(8000)
    const from = Date.now()
    try {
      await scenarios[name](t)
      assert.deepEqual(t.problems, [])
      console.log(`ok      ${name} (${Date.now() - from} ms)`)
    } catch (error) {
      failed++
      const where = error.stack?.split('\n').filter((l) => l.includes('questionnaire.mjs')).slice(0, 3).join('\n')
      console.log(`FAILED  ${name}: ${error.message}\n${where}`)
      await t.page.screenshot({ path: `${shots}FAILED-${name.replaceAll(/\W+/g, '-')}.png`, fullPage: true }).catch(() => {})
    }
    await t.context.close()
  }
  await browser.close()
  stop()
}
await Promise.all(Array.from({ length: Math.min(LOTS, names.length) }, (_, i) => lot(i)))
site.closeAllConnections()
site.close()
console.log(`${names.length - failed} of ${names.length} passed in ${Math.round((Date.now() - began) / 1000)} s`)
process.exitCode = failed || !names.length ? 1 : 0
