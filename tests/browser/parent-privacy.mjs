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

async function holdLogout(t) {
  const other = await t.context.newPage()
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
    other,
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
  await fresh.getByText('家长可以在这里').waitFor()
  assert.equal(await fresh.locator(accountEmail).textContent(), '')
  await t.signIn(first, '')
  assert.equal(await page.locator(accountEmail).textContent(), first)
}

scenarios['overlapping logout requests must both finish before a fresh read'] = async (t) => {
  await t.signIn(first, '/replays/')
  await t.page.locator(oldList).first().waitFor()
  const one = await holdLogout(t)
  const two = await holdLogout(t)
  // Start both requests in one turn, before the windows can receive each other's events.
  await Promise.all([one.click(), two.click()])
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

await runAll({
  scenarios, waits: () => false, shots: join(root, 'shots', 'parent-privacy', channel),
  file: 'parent-privacy.mjs', lots: 2, longest: 20_000,
}, async ({ browser, get }) => {
  const set = (query) => get('/mock/questionnaire?' + query)
  await set('reset=1')
  return { ...await visitor(browser), set }
})
