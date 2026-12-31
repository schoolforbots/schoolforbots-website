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

await runAll({
  scenarios, waits: () => false, shots: join(root, 'shots', 'parent-privacy', channel),
  file: 'parent-privacy.mjs', lots: 2, longest: 20_000,
}, async ({ browser, get }) => {
  const set = (query) => get('/mock/questionnaire?' + query)
  await set('reset=1')
  return { ...await visitor(browser), set }
})
