// Run against a local preview with PUBLIC_SCHOOL_API pointing to the local mock school (MOCK_OBSERVER=legend).
// node tests/browser/observer-rotation.mjs <preview origin> [chromium executable]
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const preview = new URL(process.argv[2])
const local = (url) => url.protocol === 'http:' && ['localhost', [127, 0, 0, 1].join('.')].includes(url.hostname)
assert(local(preview))
const browser = await chromium.launch({ executablePath: process.argv[3] })
try {
  const page = await browser.newPage({ hasTouch: true, isMobile: true })
  page.setDefaultTimeout(5000)
  const bar = page.getByRole('slider')
  const toggle = page.locator('[data-tour-toggle]')
  const panel = page.locator('.ui-participant-legend')
  let long = false
  let withdrawn = false
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (!local(url)) return route.abort()
    if (!url.pathname.endsWith('/observer/frame') || route.request().method() !== 'GET') return route.continue()
    const response = await route.fetch()
    const json = await response.json()
    if (json.startMs === 5000) {
      if (withdrawn)
        return route.fulfill({ response, status: 410, json: { error: { code: 'CONTENT_UNAVAILABLE', nextMs: 10000 } } })
      if (long)
        json.scene.participants.forEach((p, i) => {
          p.label = '读书会的长名字小机器人同学' + '甲乙丙丁戊己'[i]
        })
    }
    return route.fulfill({ response, json })
  })
  const rotate = async (width, height) => {
    await page.setViewportSize({ width, height })
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    )
    assert.equal(await panel.locator('li').count(), 6)
    assert(
      await panel.evaluate((el) => {
        const stage = el.parentElement,
          scene = stage.querySelector('svg').getBoundingClientRect()
        return (
          scene.width > 0 &&
          scene.height > 0 &&
          stage.scrollHeight <= stage.clientHeight + 1 &&
          stage.scrollWidth <= stage.clientWidth + 1 &&
          Array.from(el.querySelectorAll('li')).every((item) => {
            const box = item.getBoundingClientRect()
            return box.bottom <= innerHeight && box.right <= innerWidth && box.top >= 0 && box.left >= 0
          })
        )
      }),
    )
    assert.match(await panel.ariaSnapshot(), /人物为示意排列/)
    assert.equal(await bar.inputValue(), '5300')
    assert(await toggle.isEnabled())
    assert.equal(await toggle.innerText(), '继续')
    assert.equal(await page.locator('[data-tour-caption]').innerText(), '诗词社的早晨')
  }
  for (const [width, height] of [
    [320, 568],
    [360, 640],
    [375, 667],
    [390, 844],
  ]) {
    for (long of [false, true]) {
      await page.setViewportSize({ width, height })
      await page.goto(new URL('/watch/', preview).href)
      await page.getByText('早读时间').waitFor()
      await page.keyboard.press('Escape')
      await bar.evaluate((input) => {
        input.value = '5300'
        input.dispatchEvent(new Event('input'))
      })
      await panel.locator('li').nth(5).waitFor()
      await rotate(width, height)
      await rotate(height, width)
      const track = await bar.boundingBox()
      await page.mouse.move(track.x + track.width * 0.36, track.y + track.height / 2)
      await page.mouse.down()
      assert.deepEqual(await bar.boundingBox(), track)
      await page.keyboard.press('Escape')
      await page.mouse.up()
      await panel.locator('li').nth(5).waitFor()
      await rotate(width, height)
    }
  }
  await toggle.tap()
  await page.setViewportSize({ width: 844, height: 390 })
  await page.waitForFunction(() => Number(document.querySelector('input').value) > 5500)
  await page.keyboard.press('Escape')
  withdrawn = true
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByText('这段内容已不可用', { exact: false }).waitFor()
  assert.equal(await panel.count(), 0)
  assert.doesNotMatch(await page.locator('body').ariaSnapshot(), /人物为示意排列|诗词社的早晨/)
} finally {
  await browser.close()
}
