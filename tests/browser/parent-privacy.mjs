// Run against a build for http://localhost:4352, as in harness.mjs.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { channel, ORIGIN, root, runAll, visitor } from './harness.mjs'

const first = 'a@example.invalid'
const second = 'b@example.invalid'
const loginOut = '[data-parent-login] [data-sign-out]'

const scenarios = {
  async 'a second code request never inherits the first credentials'(t) {
    await t.signIn(first, '')
    await t.page.locator(loginOut).click()
    await t.page.locator('#login-email').waitFor()
    assert.equal(await t.page.locator('#login-email').inputValue(), '')
    await t.page.locator('#login-email').fill(second)
    await t.page.locator('[data-email-form] button').click()
    await t.page.locator('#login-code').waitFor()
    assert.equal(await t.page.locator('#login-code').inputValue(), '')
    assert(!(await t.page.locator('[data-parent-login]').textContent()).includes(first))
  },

  async 'a failed account check does not uncover a cached classroom'(t) {
    await t.signIn(first, '/replays/')
    await t.page.locator('[data-items] [data-open]').first().click()
    await t.page.locator('[data-replay] .rv-title').waitFor()
    await t.open('/login/')
    await t.set('fault=me:internal_error')
    await t.back()
    await t.kept()
    await t.page.getByText('暂时读不到回放').waitFor()
    for (const selector of ['[data-replay]', '[data-items]', '[data-children]', '.wide-account [data-account-email]']) {
      assert.equal(await t.page.locator(selector).textContent(), '')
    }
  },

  async 'late classroom data after another tab signs out is never displayed'(t) {
    await t.signIn(first, '/replays/')
    const link = t.page.locator('[data-items] [data-open]').first()
    await link.waitFor()
    // Read a real fixture through the browser's isolated school mapping, then
    // hold the same response on a second visit until after the other tab signs out.
    const loaded = t.page.waitForResponse((r) => r.url().includes('/parent/replays/classes/'))
    await link.click()
    const response = await loaded
    assert.equal(response.status(), 200)
    const body = await response.body()
    await t.back()
    await link.waitFor()
    const held = Promise.withResolvers()
    const release = Promise.withResolvers()
    await t.page.route('**/parent/replays/classes/*', async (route) => {
      held.resolve()
      await release.promise
      await route.fulfill({ body, contentType: 'application/json', headers: {
        'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Credentials': 'true',
      } })
    })
    await link.click()
    await held.promise
    const other = await t.context.newPage()
    await other.goto(new URL('/login/', t.page.url()).href)
    await other.locator(loginOut).click()
    await t.page.getByText('登录后可以看自家孩子的回放。').waitFor()
    const delivered = t.page.waitForResponse((r) => r.url().includes('/parent/replays/classes/'))
    release.resolve()
    await (await delivered).finished()
    await t.page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    assert(await t.page.locator('[data-replay-view]').isHidden())
    assert.equal(await t.page.locator('[data-replay]').textContent(), '')
    assert.equal(await t.page.locator('[data-items]').textContent(), '')
  },
}

for (const detail of [false, true]) {
  scenarios[`history cache after logout, ${detail ? 'classroom' : 'list'}`] = async (t) => {
    const { page } = t
    await page.addInitScript(() => {
      addEventListener('pageshow', (event) => {
        if (event.persisted) requestAnimationFrame(() => {
          window.firstFrame = ['[data-items]', '[data-replay]', '[data-children]', '[data-account-email]']
            .map((s) => document.querySelector(s)?.textContent)
        })
      })
    })
    await t.signIn(first, '/replays/')
    const link = page.locator('[data-items] [data-open]').first()
    await link.waitFor()
    if (detail) {
      await link.click()
      await page.locator('[data-replay] .rv-title').waitFor()
    }
    await t.open('/login/')
    await page.locator(loginOut).click()
    await page.getByText('已经退出。').waitFor()
    await t.set('fault=me:held&times=1')
    await t.back()
    await t.kept()
    await page.waitForFunction(() => window.firstFrame)
    assert.deepEqual(await page.evaluate(() => window.firstFrame), ['', '', '', ''])
    await t.set('release=1')
    await page.getByText('登录后可以看自家孩子的回放。').waitFor()
    assert(await page.locator('[data-replay-view]').isHidden())
    assert(await page.locator('[data-replays-page] [data-list]').isHidden())
  }
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms))

async function holdLogout(t, other = null) {
  other ??= await t.context.newPage()
  await other.goto(ORIGIN + '/login/')
  await other.locator(loginOut).waitFor()
  const start = Promise.withResolvers()
  const finish = Promise.withResolvers()
  await other.route('**/parent/logout', async (route) => {
    start.resolve()
    const status = await finish.promise
    if (other.isClosed()) return
    if (status === 'send') await route.continue()
    else if (status === 'cut') await route.abort()
    else await route.fulfill({ status, json: { error: { code: 'rate_limited' } }, headers: {
      'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Credentials': 'true',
    } })
  })
  return {
    other, started: start.promise,
    async click() {
      await other.locator(loginOut).evaluate((button) => button.click())
      await start.promise
    },
    finish: finish.resolve,
  }
}

const isVisible = (page) => page.evaluate(() => document.visibilityState === 'visible')
const accountEmail = '.wide-account [data-account-email]'
const oldList = '[data-items] [data-open]'
async function protectedReplay(page) {
  await page.waitForFunction(() => !document.querySelector('[data-children]').textContent)
  for (const s of ['[data-children]', '[data-items]', '[data-replay]', accountEmail]) {
    assert.equal(await page.locator(s).textContent(), '', s)
  }
  assert(await page.locator('[data-replay-view]').isHidden())
}

for (const result of ['send', 429, 'cut', 'close']) {
  scenarios[`visible windows, held logout: ${result}`] = async (t) => {
    const { page } = t
    await t.signIn(first, '/replays/')
    await page.locator(oldList).first().click()
    await page.locator('[data-replay] .rv-title').waitFor()
    const step = await holdLogout(t)
    assert(await isVisible(page) && await isVisible(step.other))
    await page.locator('.wide-account summary').click()
    await page.locator('.wide-account [data-account-email]').waitFor()
    let reads = 0
    page.on('request', (r) => { if (r.url().endsWith('/parent/me')) reads++ })
    await step.click()
    await protectedReplay(page)
    assert(await isVisible(page) && await isVisible(step.other))
    await pause(250)
    await protectedReplay(page)
    assert.equal(reads, 0, 'the old cookie must not restore this family during logout')
    // A new document cannot rely on having received the first notification.
    const fresh = await t.context.newPage()
    await fresh.goto(ORIGIN + '/replays/')
    await pause(150)
    await protectedReplay(fresh)
    if (result === 'close') await step.other.close()
    step.finish(result)
    if (result === 429) {
      await page.locator('[data-replay] .rv-title').waitFor()
      await fresh.locator(oldList).first().waitFor()
      assert.equal(await page.locator(accountEmail).textContent(), first)
      assert(reads > 0)
      return
    }
    for (const p of [page, fresh]) {
      await p.getByText('登录后可以看自家孩子的回放。').waitFor({ timeout: 10_000 })
      await protectedReplay(p)
    }
    if (result === 'send') return
    // No receipt. Even on reload the old cookie alone is not enough.
    await page.reload()
    await page.getByText('登录后可以看自家孩子的回放。').waitFor()
    await protectedReplay(page)
    await t.signIn(second, '')
    await fresh.waitForFunction((address) => document.querySelector('.wide-account [data-account-email]').textContent === address, second)
  }
}

scenarios['a classroom reply while logout is still pending'] = async (t) => {
  const { page } = t
  await t.signIn(first, '/replays/')
  await page.locator(oldList).first().waitFor()
  const step = await holdLogout(t)
  const held = await t.stop('**/parent/replays/classes/*')
  await page.locator(oldList).first().click()
  await held.asked
  await step.click()
  await protectedReplay(page)
  const reply = page.waitForResponse((r) => r.url().includes('/parent/replays/classes/'))
  held.go()
  assert.equal((await reply).status(), 200, 'the school still accepts the cookie')
  await pause(120)
  await protectedReplay(page)
  step.finish('send')
  await page.getByText('登录后可以看自家孩子的回放。').waitFor()
}

scenarios['old sign-in held until a second family signs in and out'] = async (t) => {
  const { page, context } = t
  await t.open('/login/')
  const other = await visitor(context.browser(), { context })
  await other.open('/login/')
  const held = await t.stop('**/parent/login')
  await page.locator('#login-email').fill(first)
  await page.locator('[data-email-form] button').click()
  await page.locator('#login-code').fill('123456')
  await page.locator('[data-code-form] button').click()
  await held.asked
  const aborted = page.waitForEvent('requestfailed', (r) => r.url().endsWith('/parent/login'))
  await other.signIn(second, '')
  await other.page.locator(loginOut).click()
  await other.page.getByText('已经退出。').waitFor()
  held.go()
  await aborted
  await page.locator('#login-email').waitFor()
  assert.equal(await page.locator('#login-email').inputValue(), '')
  const fresh = await context.newPage()
  await fresh.goto(ORIGIN + '/portrait/')
  await fresh.getByText(/家长可以在这里|现在没有开放交形象图/).waitFor()
  assert.equal(await fresh.locator(accountEmail).textContent(), '')
  await t.signIn(first, '')
  assert.equal(await page.locator(accountEmail).textContent(), first)
}

scenarios['overlapping logout requests must both finish before a fresh read'] = async (t) => {
  await t.signIn(first, '/replays/')
  await t.page.locator(oldList).first().waitFor()
  // Use same-origin popups so both active buttons are clicked in a single
  // browser task. Separate automation calls can race the storage event.
  const popup = async () => {
    const opened = t.page.waitForEvent('popup')
    await t.page.evaluate(() => { (window.logoutWindows ??= []).push(window.open('about:blank')) })
    return holdLogout(t, await opened)
  }
  const one = await popup()
  const two = await popup()
  await t.page.evaluate((selector) => {
    for (const w of window.logoutWindows) w.document.querySelector(selector).click()
  }, loginOut)
  await Promise.all([one.started, two.started])
  await protectedReplay(t.page)
  one.finish(429)
  await pause(350)
  await protectedReplay(t.page)
  two.finish(429)
  await t.page.locator(oldList).first().waitFor()
  assert.equal(await t.page.locator(accountEmail).textContent(), first)
}

for (const width of [390, 1280]) {
  scenarios[`account menu, old reply after another family signs in, ${width}`] = async (t) => {
    const { page, context } = t
    await page.setViewportSize({ width, height: 844 })
    await t.signIn(first, '/wall/')
    const other = await visitor(context.browser(), { context })
    await other.open('/login/')
    await other.page.locator(loginOut).waitFor()
    const block = width === 390 ? '.line-account' : '.wide-account'
    const summary = page.locator(width === 390 ? 'details.menu > summary' : '.wide-account summary')
    const address = page.locator(block + ' [data-account-email]')
    await page.waitForFunction((email) => document.querySelector('[data-account-email]').textContent === email, first)
    const asked = Promise.withResolvers()
    const release = Promise.withResolvers()
    let delayed = false
    await page.route('**/parent/me', async (route) => {
      if (delayed) return route.continue()
      delayed = true
      asked.resolve()
      await release.promise
      await route.fulfill({
        json: { email: first, portraits: { open: false, kept: true } },
        headers: { 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Credentials': 'true' },
      })
    })
    await summary.click()
    await asked.promise
    assert.equal(await address.textContent(), '')
    await other.page.locator(loginOut).click()
    await other.page.getByText('已经退出。').waitFor()
    await other.signIn(second, '')
    await page.waitForFunction((email) => document.querySelector('[data-account-email]').textContent === email, second)
    const late = page.waitForResponse((r) => r.url().endsWith('/parent/me'))
    release.resolve()
    assert.equal((await (await late).json()).email, first)
    await pause(150)
    assert.equal(await address.textContent(), second)
    assert(!(await page.locator('[data-parent-account]').allTextContents()).join('').includes(first))
  }
}

const mePath = '**/parent/me'
const cors = { 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Credentials': 'true' }
const accountButton = '.wide-account summary'
const compactButton = 'details.menu > summary'

for (const result of ['expired', 'offline', 'switched']) {
  scenarios[`identity check during playback: ${result}`] = async (t) => {
    const { page } = t
    await t.signIn(first, '/replays/')
    await page.locator(oldList).first().click()
    const player = page.locator('[data-replay] .ui-replay[data-enhanced]')
    await player.locator('.ui-replay__play').click()
    const original = await player.elementHandle()
    const oldTitle = await page.title()
    const reads = []
    page.on('request', (r) => { if (r.url().endsWith('/parent/me')) reads.push(true) })
    await page.locator(accountButton).click()
    await page.locator(accountEmail).waitFor()
    assert(await original.evaluate((node) => node.isConnected && node.dataset.state === 'playing'))
    await page.locator(accountButton).press('Escape')
    if (result === 'expired') await t.context.clearCookies()
    if (result === 'offline') await page.route(mePath, (route) => route.abort())
    if (result === 'switched') await page.route(mePath, (route) => route.fulfill({
      headers: cors, json: { email: second, children: [], portraits: { open: false, kept: false } },
    }))
    await page.locator(accountButton).press('Enter')
    await page.getByText(result === 'offline' ? /暂时读不到回放/ : result === 'expired' ? /登录后可以看自家孩子/ : /还没有学生/).waitFor()
    if (result !== 'switched') await protectedReplay(page)
    else assert.equal(await page.locator(accountEmail).textContent(), second)
    for (const selector of ['[data-items]', '[data-children]', '[data-replay]']) assert.equal(await page.locator(selector).textContent(), '')
    assert.notEqual(await page.title(), oldTitle)
    assert.equal(await page.title(), '回放 · 机器人校园 School for Bots')
    assert(await original.evaluate((node) => !node.isConnected && !node.hasAttribute('data-enhanced')))
    await original.dispose()
    await pause(150)
    assert.equal(reads.length, 2)
  }
}

scenarios['identity check after expiry clears the list and rejects an older classroom answer'] = async (t) => {
  const { page } = t
  await t.signIn(first, '/replays/')
  const link = page.locator(oldList).first()
  const response = page.waitForResponse((r) => r.url().includes('/parent/replays/classes/'))
  await link.click()
  const body = await (await response).body()
  await t.back()
  await link.waitFor()
  const asked = Promise.withResolvers()
  const release = Promise.withResolvers()
  await page.route('**/parent/replays/classes/*', async (route) => {
    asked.resolve()
    await release.promise
    await route.fulfill({ body, headers: cors, contentType: 'application/json' })
  })
  await link.click()
  await asked.promise
  await t.context.clearCookies()
  await page.locator(accountButton).click()
  await protectedReplay(page)
  const late = page.waitForResponse((r) => r.url().includes('/parent/replays/classes/'))
  release.resolve()
  assert.equal((await late).status(), 200)
  await pause(150)
  await protectedReplay(page)
  assert.equal(await page.title(), '回放 · 机器人校园 School for Bots')
}

scenarios['identity check clears login and code when confirmation fails'] = async (t) => {
  const { page } = t
  await t.signIn(first, '')
  await t.context.clearCookies()
  await page.locator(accountButton).click()
  await page.locator('#login-email').waitFor()
  assert(!(await page.locator('[data-signed-in]').textContent()).includes(first))
  await page.locator('#login-email').fill(first)
  await page.locator('[data-email-form] button').click()
  await page.locator('#login-code').fill('123456')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route(mePath, (r) => r.abort(), { times: 1 })
  await page.locator(compactButton).press('Enter')
  await page.getByText(/暂时无法确认登录状态/).waitFor()
  assert.equal(await page.locator('#login-code').inputValue(), '')
  assert.equal(await page.locator('#login-email').inputValue(), '')
  assert(!(await page.locator('[data-parent-login]').textContent()).includes(first))
  assert(!(await page.locator('[data-message]').textContent()).includes('已经退出'))
  await page.locator(compactButton).click()
  await t.signIn(second, '')
  assert.equal(await page.locator(accountEmail).textContent(), second)
}

scenarios['identity check cancels a login that has not received its cookie'] = async (t) => {
  const { page } = t
  await page.setViewportSize({ width: 390, height: 844 })
  await t.open('/login/')
  const held = await t.stop('**/parent/login')
  await page.locator('#login-email').fill(first)
  await page.locator('[data-email-form] button').click()
  await page.locator('#login-code').fill('123456')
  await page.locator('[data-code-form] button').click()
  await held.asked
  const aborted = page.waitForEvent('requestfailed', (r) => r.url().endsWith('/parent/login'))
  await page.locator(compactButton).click()
  await page.locator('#login-email').waitFor()
  held.go()
  await aborted
  assert.equal(await page.locator('#login-code').inputValue(), '')
  assert.equal(await page.locator(accountEmail).textContent(), '')
}

scenarios['identity check on the closed questionnaire does not read or submit answers'] = async (t) => {
  const { page } = t
  let forms = 0
  page.on('request', (r) => { if (r.url().includes('/parent/questionnaire')) forms++ })
  await t.signIn(first, '')
  let reads = 0
  await page.route(mePath, (r) => ++reads === 2 ? r.abort() : r.fulfill({
    headers: cors, json: { email: first, children: [], questionnaire: { open: false } },
  }))
  await t.open('/questionnaire/')
  await page.getByText('问卷现在没有开放。').waitFor()
  await page.locator(accountButton).click()
  await page.getByText(/暂时连不上学校，问卷没有读到/).waitFor()
  assert.equal(await page.locator('[data-questionnaire] textarea').count(), 0)
  await page.locator('[data-questionnaire]').getByRole('button', { name: '重试' }).click()
  await page.getByText('问卷现在没有开放。').waitFor()
  assert.equal(forms, 0)
  assert.equal(reads, 3)
}

scenarios['identity check expires a visible list and ignores an older successful check'] = async (t) => {
  const { page } = t
  await t.signIn(first, '/replays/')
  await page.locator(oldList).first().waitFor()
  const waiting = Promise.withResolvers()
  const release = Promise.withResolvers()
  let reads = 0
  await page.route(mePath, async (r) => {
    if (++reads > 1) return r.continue()
    waiting.resolve()
    await release.promise
    await r.fulfill({ headers: cors, json: { email: first, children: [], portraits: { open: false, kept: true } } })
  })
  const summary = page.locator(accountButton)
  await summary.click()
  await waiting.promise
  await summary.press('Escape')
  await t.context.clearCookies()
  await summary.press('Enter')
  await protectedReplay(page)
  const delivered = page.waitForResponse((r) => r.url().endsWith('/parent/me'))
  release.resolve()
  assert.equal((await delivered).status(), 200)
  await pause(150)
  await protectedReplay(page)
  assert.equal(reads, 2)
}

const classroom = '[data-replay] .ui-replay[data-enhanced]'
const replayRoot = '[data-replays-page]'
const publicTitle = '回放 · 机器人校园 School for Bots'

async function hiddenWhileChecking(page, root) {
  assert(await page.locator(root).evaluate((e) => e.inert && !e.getClientRects().length))
  assert.equal(await page.locator(accountEmail).textContent(), '')
}

for (const playing of [true, false]) {
  scenarios[`window check holds a ${playing ? 'playing' : 'paused'} classroom and restores the same step`] = async (t) => {
    const { page } = t
    await t.signIn(first, '/replays/')
    await page.locator(oldList).first().click()
    const player = page.locator(classroom)
    await player.locator('.ui-replay__next').click()
    if (playing) await player.locator('.ui-replay__play').click()
    const original = await player.elementHandle()
    const title = await page.title()
    const held = await t.stop(mePath)
    if (!playing) await page.setViewportSize({ width: 390, height: 844 })
    const trigger = page.locator(playing ? accountButton : compactButton)
    await trigger.press('Enter')
    await held.asked
    await hiddenWhileChecking(page, replayRoot)
    assert.equal(await page.title(), publicTitle)
    const step = player.locator('.ui-replay__scrubber')
    const index = await step.inputValue()
    assert(+index > 0)
    assert.equal(await player.getAttribute('data-state'), 'paused')
    await player.locator('.ui-replay__play').evaluate((button) => button.click())
    await pause(350)
    assert.equal(await player.getAttribute('data-state'), 'paused')
    assert.equal(await step.inputValue(), index)
    held.go()
    await player.waitFor()
    assert(await original.evaluate((node) => node.isConnected))
    assert.equal(await page.title(), title)
    assert.equal(await step.inputValue(), index)
    assert.equal(await player.getAttribute('data-state'), playing ? 'playing' : 'paused')
    await original.dispose()
  }
}

scenarios['window check holds late classroom rendering until the identity decision'] = async (t) => {
  const { page } = t
  await t.signIn(first, '/replays/')
  const old = await t.stop('**/parent/replays/classes/*')
  await page.locator(oldList).first().click()
  await old.asked
  const held = await t.stop(mePath)
  await page.locator(accountButton).click()
  await held.asked
  const late = page.waitForResponse((r) => r.url().includes('/parent/replays/classes/'))
  old.go()
  assert.equal((await late).status(), 200)
  await pause(150)
  await hiddenWhileChecking(page, replayRoot)
  assert.equal(await page.locator(classroom).count(), 0)
  assert.equal(await page.title(), publicTitle)
  await t.context.clearCookies()
  held.go()
  await page.getByText('登录后可以看自家孩子的回放。').waitFor()
  await protectedReplay(page)
}

scenarios['window check only one window asks, passive playback and login are protected without echoes'] = async (t) => {
  const { page, context } = t
  await t.signIn(first, '/replays/')
  await page.locator(oldList).first().click()
  await page.locator(classroom + ' .ui-replay__play').click()
  const original = await page.locator(classroom).elementHandle()
  const passive = await visitor(context.browser(), { context })
  const issuer = await visitor(context.browser(), { context })
  for (const v of [passive, issuer]) {
    await v.open('/login/')
    await v.page.locator(loginOut).waitFor()
  }
  const windows = [page, passive.page, issuer.page]
  const reads = [0, 0, 0]
  for (const [i, w] of windows.entries()) {
    assert(await isVisible(w))
    w.on('request', (r) => { if (r.url().endsWith('/parent/me')) reads[i]++ })
  }
  const playbackRead = await t.stop(mePath)
  const loginRead = await passive.stop(mePath)
  const issuingRead = await issuer.stop(mePath)
  await context.clearCookies()
  await issuer.page.locator(accountButton).click()
  await issuingRead.asked
  await hiddenWhileChecking(issuer.page, '[data-parent-login]')
  assert.deepEqual(reads, [0, 0, 1])
  issuingRead.go()
  await Promise.all([playbackRead.asked, loginRead.asked])
  await hiddenWhileChecking(page, replayRoot)
  await hiddenWhileChecking(passive.page, '[data-parent-login]')
  assert.equal(await page.title(), publicTitle)
  assert.equal(await page.locator(classroom).getAttribute('data-state'), 'paused')
  for (const w of windows) assert(await isVisible(w))
  playbackRead.go()
  loginRead.go()
  await page.getByText('登录后可以看自家孩子的回放。').waitFor()
  await protectedReplay(page)
  assert(await original.evaluate((node) => !node.hasAttribute('data-enhanced')))
  await original.dispose()
  for (const w of windows.slice(1)) {
    await w.locator('#login-email').waitFor()
    assert(!(await w.locator('[data-parent-login]').textContent()).includes(first))
  }
  await pause(250)
  assert.deepEqual(reads, [1, 1, 1])
}

scenarios['window check one network failure does not log another window out'] = async (t) => {
  await t.signIn(first, '/replays/')
  const { page, context } = t
  await page.locator(oldList).first().waitFor()
  const issuer = await visitor(context.browser(), { context })
  await issuer.open('/login/')
  await issuer.page.locator(loginOut).waitFor()
  let reads = 0
  page.on('request', (r) => { if (r.url().endsWith('/parent/me')) reads++ })
  await issuer.page.route(mePath, (r) => r.abort())
  await issuer.page.locator(accountButton).click()
  await issuer.page.getByText(/暂时无法确认登录状态/).waitFor()
  await pause(300)
  assert.equal(reads, 0)
  assert(await page.locator(oldList).first().isVisible())
  assert.equal(await page.locator(accountEmail).textContent(), first)
}

scenarios['window check a delayed expiry notice cannot cancel a newer login'] = async (t) => {
  const { page, context } = t
  await t.open('/login/')
  const peer = await context.newPage()
  await peer.goto(ORIGIN + '/login/')
  const notice = () => peer.evaluate(() => {
    const channel = new BroadcastChannel('sfb-parent-change')
    channel.postMessage('expired')
    channel.close()
  })
  const held = await t.stop('**/parent/login')
  await page.locator('#login-email').fill(second)
  await page.locator('[data-email-form] button').click()
  await page.locator('#login-code').fill('123456')
  await page.locator('[data-code-form] button').click()
  await held.asked
  await notice()
  await pause(150)
  held.go()
  await page.locator(loginOut).waitFor()
  await page.waitForFunction((email) => document.querySelector('[data-account-email]').textContent === email, second)
  const recheck = await t.stop(mePath)
  await notice()
  await recheck.asked
  await hiddenWhileChecking(page, '[data-parent-login]')
  recheck.go()
  await page.locator(loginOut).waitFor()
  assert.equal(await page.locator(accountEmail).textContent(), second)
}

scenarios['window check hides a pending code and blocks its submit before a failed check'] = async (t) => {
  const { page } = t
  await page.setViewportSize({ width: 390, height: 844 })
  await t.open('/login/')
  await page.locator('#login-email').fill(first)
  await page.locator('[data-email-form] button').click()
  await page.locator('#login-code').fill('123456')
  const old = await page.locator('[data-code-form] button').elementHandle()
  const asked = Promise.withResolvers()
  const release = Promise.withResolvers()
  let attempts = 0
  page.on('request', (r) => { if (r.url().endsWith('/parent/login')) attempts++ })
  await page.route(mePath, async (r) => {
    asked.resolve()
    await release.promise
    await r.abort()
  })
  await page.locator(compactButton).press('Space')
  await asked.promise
  await hiddenWhileChecking(page, '[data-parent-login]')
  await old.evaluate((button) => button.click())
  release.resolve()
  await page.getByText(/暂时无法确认登录状态/).waitFor()
  assert.equal(await page.locator('#login-code').inputValue(), '')
  assert.equal(await page.locator('#login-email').inputValue(), '')
  assert.equal(attempts, 0)
  await old.dispose()
}

scenarios['window check a stale 401 after a newer login neither clears nor notifies it'] = async (t) => {
  const { page, context } = t
  await t.signIn(first, '')
  await page.locator(loginOut).waitFor()
  const asked = Promise.withResolvers()
  const release = Promise.withResolvers()
  await page.route(mePath, async (r) => {
    asked.resolve()
    await release.promise
    await r.fulfill({ status: 401, headers: cors, json: { error: { code: 'not_logged_in' } } })
  }, { times: 1 })
  await page.locator(accountButton).click()
  await asked.promise
  await hiddenWhileChecking(page, '[data-parent-login]')
  await context.clearCookies()
  const other = await visitor(context.browser(), { context })
  await other.signIn(second, '')
  await page.waitForFunction((email) => document.querySelector('[data-account-email]').textContent === email, second)
  let reads = 0
  other.page.on('request', (r) => { if (r.url().endsWith('/parent/me')) reads++ })
  const late = page.waitForResponse((r) => r.url().endsWith('/parent/me') && r.status() === 401)
  release.resolve()
  await late
  await pause(200)
  for (const w of [page, other.page]) {
    assert.equal(await w.locator(accountEmail).textContent(), second)
    assert((await w.locator('[data-signed-in]').textContent()).includes(second))
  }
  assert.equal(reads, 0)
}

scenarios['window check does not read answers on a closed questionnaire'] = async (t) => {
  const { page } = t
  let forms = 0
  page.on('request', (r) => { if (r.url().includes('/parent/questionnaire')) forms++ })
  await t.signIn(first, '')
  const asked = Promise.withResolvers()
  const release = Promise.withResolvers()
  let reads = 0
  await page.route(mePath, async (r) => {
    if (++reads === 2) {
      asked.resolve()
      await release.promise
    }
    await r.fulfill({ headers: cors, json: { email: first, children: [], questionnaire: { open: false } } })
  })
  await t.open('/questionnaire/')
  await page.getByText('问卷现在没有开放。').waitFor()
  await page.locator(accountButton).click()
  await asked.promise
  await hiddenWhileChecking(page, '[data-questionnaire]')
  release.resolve()
  await page.getByText('问卷现在没有开放。').waitFor()
  assert.equal(forms, 0)
  assert.equal(reads, 2)
}

await runAll({
  scenarios, waits: () => false, shots: join(root, 'shots', 'parent-privacy', channel),
  file: 'parent-privacy.mjs', lots: 2, longest: 20_000,
}, async ({ browser, get }) => {
  const set = (query) => get('/mock/questionnaire?' + query)
  await set('reset=1')
  return { ...await visitor(browser), set }
})
