// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanUp, watch } from './page'

type Page = ReturnType<typeof watch>
let page: Page
const open = (...args: Parameters<typeof watch>) => (page = watch(...args))
afterEach(() => cleanUp(page))

const inside = () => !page.get('room').hidden
/** Runs until the first drawing is on screen. */
const toDrawing = () => page.until(page.drawn)
const ART = /蜡烛|太阳|小船|创作于|记录于|猜猜|看看这幅画/

describe('midnight', () => {
  it('explains the quiet, plays two drawings, asks for no answer early and returns to a new sample', async () => {
    const { get, advance, requests, frames, seen } = open('three')
    await advance(300)
    expect(seen()).toMatch(/现场 \|.*采样于 1月15日 00:00:0\d.*很安静.*按校历/)
    await toDrawing()
    expect(seen()).toMatch(/回顾.*记录于 1月11日 20:00.*创作于 1月10日/)
    await advance(2900)
    expect(seen()).not.toContain('猜猜')
    await advance(400)
    expect(seen()).toContain('猜猜画的是什么')
    await advance(5400)
    expect(frames()).not.toContain('9000')
    expect(seen()).not.toContain('蜡烛')
    await advance(700)
    expect(seen()).toContain('答案是蜡烛')
    await advance(4000)
    expect(seen()).toMatch(/创作于 1月8日/)
    expect(seen()).not.toContain('蜡烛')
    page.observer.state.places = [{ place: 'library', count: 2 }]
    await page.until(() => seen().includes('猜画结束了'), 15_000)
    expect(seen()).toContain('图书馆还有 2 人')
    expect(performance.now()).toBeLessThan(60_000)
    await advance(20_000)
    expect(seen()).toContain('猜画结束了')
    expect(page.drawn()).toBe(false)
    expect(get('tour-toggle').hidden).toBe(true)
    expect(requests.every((r) => r.init.credentials === 'omit' && r.init.cache === 'no-store')).toBe(true)
    expect(requests.every((r) => /\/v1\/observer\/(environment|current|frame)$/.test(r.url.pathname))).toBe(true)
  })

  it('plays a single drawing once', async () => {
    const { until, seen, frames } = open('one')
    await until(() => seen().includes('猜画结束了'), 25_000)
    expect(new Set(frames())).toEqual(new Set(['0', '3000', '9000']))
  })

  it.each([
    ['empty', '没有可以看的画'],
    ['sitting', '教室还有 2 人'],
  ])('ends within 5 seconds with nothing to show, and says not to wait (%s)', async (scenario, words) => {
    const { advance, seen, get, frames } = open(scenario)
    await advance(300)
    expect(seen()).toContain(words)
    expect(seen()).toContain('不用再等了')
    expect(get('tour-toggle').hidden).toBe(true)
    expect(frames()).toEqual([])
  })

  it('does not take a program that is not ready for an empty one', async () => {
    const { advance, seen, get, until, observer } = open('pending')
    await advance(300)
    expect(seen()).toContain('画还在准备')
    expect(seen()).not.toContain('没有可以看的画')
    observer.state.program = null
    get('retry').click()
    await until(page.drawn)
  })
})

describe('withdrawal', () => {
  it.each([
    ['look', 500],
    ['question', 5000],
    ['reveal', 10_500],
  ])('clears a drawing withdrawn during its %s and goes to the next', async (_, into) => {
    const { advance, observer, seen, slider, until } = open('guess')
    await toDrawing()
    await advance(into)
    observer.revoke(0)
    await until(() => !/1月10日|蜡烛/.test(seen()), 2000)
    await until(() => seen().includes('创作于 1月8日'), 3000)
    expect(Number(slider.value)).toBeGreaterThanOrEqual(13_000)
    expect(seen()).not.toContain('太阳')
  })

  it('leaves only a notice while paused, and moves on when told to', async () => {
    const { advance, observer, seen, slider, get, drawn } = open('guess')
    await toDrawing()
    await advance(5000)
    get('tour-toggle').click()
    const at = slider.value
    observer.revoke(0)
    await advance(2000)
    expect(drawn()).toBe(false)
    expect(seen()).toMatch(/^这幅画现在不可用/)
    await advance(10_000)
    expect(slider.value).toBe(at)
    expect(seen()).not.toMatch(ART)
    get('tour-toggle').click()
    await advance(300)
    expect(seen()).toContain('创作于 1月8日')
  })

  it('returns to the campus when no drawing is left', async () => {
    const { advance, observer, seen, until, get } = open('one')
    await toDrawing()
    observer.revoke(0)
    await until(() => seen().includes('没有可以继续看的画了'), 3000)
    expect(seen()).toContain('现场，采样于')
    expect(get('progress').hidden).toBe(true)
    await advance(5000)
    expect(seen()).not.toMatch(ART)
  })

  it('skips a withdrawn drawing dropped onto while playing, and never shows it while paused', async () => {
    const { advance, observer, seen, seek, slider, get, drawn } = open('guess')
    await toDrawing()
    observer.revoke(1)
    seek(16_000)
    await advance(300)
    expect(seen()).toContain('没有可以继续看的画了')
    seek(9000)
    get('tour-toggle').click()
    await advance(300)
    expect(seen()).toContain('答案是蜡烛')
    seek(22_500)
    expect(drawn()).toBe(false)
    await advance(5000)
    expect(slider.value).toBe('22500')
    expect(seen()).toMatch(/^这幅画现在不可用/)
  })

  it('lets a refusal that comes late clear its own drawing, whichever part is on screen', async () => {
    const late = Promise.withResolvers<[number, unknown]>()
    const { advance, seen, seek, get, hooks, drawn } = open('guess')
    await toDrawing()
    get('tour-toggle').click()
    hooks.deaf = true
    hooks.before = (_, at) => (at === '3000' ? late.promise : undefined)
    seek(4000)
    seek(9500)
    await advance(100)
    expect(seen()).toContain('答案是蜡烛')
    late.resolve([410, { error: { code: 'CONTENT_UNAVAILABLE', startMs: 0, endMs: 13_000, nextMs: 13_000 } }])
    await advance(50)
    expect(drawn()).toBe(false)
    expect(seen()).toMatch(/^这幅画现在不可用/)
  })

  it('never lets a late success bring anything back', async () => {
    const late = Promise.withResolvers<[number, unknown] | undefined>()
    const { advance, seen, seek, get, hooks, observer, drawn } = open('guess')
    await toDrawing()
    get('tour-toggle').click()
    // The request is made while the drawing is allowed. Its answer is held back.
    hooks.deaf = true
    hooks.before = async (_, at, answer) => {
      if (at !== '3000') return
      const success = answer()
      await late.promise
      return success
    }
    seek(4000)
    await advance(0)
    seek(14_000)
    await advance(300)
    expect(seen()).toContain('创作于 1月8日')
    late.resolve(undefined)
    await advance(300)
    expect(seen()).toContain('创作于 1月8日')
    expect(seen()).not.toContain('1月10日')
    observer.revoke(1)
    await advance(2000)
    expect(drawn()).toBe(false)
  })
})

describe('permission', () => {
  it('is renewed about once a second, always at the start of the part', async () => {
    const { advance, frames, get, slider } = open('guess')
    await toDrawing()
    get('tour-toggle').click()
    const before = frames().length
    await advance(30_000)
    expect(new Set(frames().slice(before))).toEqual(new Set(['0']))
    expect(frames().length - before).toBeGreaterThan(24)
    expect(frames().length - before).toBeLessThan(35)
    expect(Number(slider.value)).toBeLessThan(500)
  })

  it('clears the drawing before the last permission runs out when renewals hang', async () => {
    const { advance, hooks, seen, drawn, get } = open('guess')
    await toDrawing()
    hooks.before = () => new Promise(() => {})
    await advance(1950)
    expect(drawn()).toBe(false)
    expect(seen()).toContain('正在重新确认')
    expect(get('retry').hidden).toBe(false)
    await advance(4600)
    expect(seen()).toContain('没有回应')
    hooks.before = undefined
    get('retry').click()
    await advance(100)
    expect(drawn()).toBe(true)
  })

  it('is over after a sleep the monotonic clock did not see', async () => {
    const { advance, drawn, hooks, get, seen } = open('guess')
    await toDrawing()
    get('tour-toggle').click()
    hooks.before = () => new Promise(() => {})
    vi.setSystemTime(Date.now() + 60_000)
    await advance(50)
    expect(drawn()).toBe(false)
    expect(seen()).not.toMatch(ART)
  })

  it('is not granted by an answer that was on its way during a sleep', async () => {
    const { advance, drawn, hooks } = open('guess')
    await page.until(() => page.requests.some((r) => r.route === 'current'))
    const late = Promise.withResolvers<void>()
    hooks.before = async (route, _, answer) => {
      if (route !== 'frame') return
      const old = answer()
      await late.promise
      return old
    }
    await page.until(() => page.frames().length === 1)
    hooks.before = () => new Promise(() => {})
    vi.setSystemTime(Date.now() + 800 + 2000)
    late.resolve()
    await advance(0)
    expect(drawn()).toBe(false)
  })

  it('is never assumed when the school cannot confirm it', async () => {
    const { advance, hooks, seen, drawn, get } = open('guess')
    await toDrawing()
    hooks.before = async (route) => (route === 'frame' ? [503, { error: { code: 'POLICY_UNKNOWN' } }] : undefined)
    await advance(1100)
    expect(drawn()).toBe(false)
    expect(seen()).toContain('无法确认')
    hooks.before = undefined
    get('retry').click()
    await advance(100)
    expect(drawn()).toBe(true)
  })
})

describe('seeking and ending', () => {
  it('shows what belongs to the position on either side of every boundary', async () => {
    const { advance, seek, seen, get, slider } = open('guess')
    await toDrawing()
    get('tour-toggle').click()
    for (const [at, words] of [
      [2999, '看看这幅画'], [3000, '猜猜'], [8999, '猜猜'], [9000, '答案是蜡烛'], [12_999, '答案是蜡烛'],
      [13_000, '看看这幅画'], [15_999, '看看这幅画'], [16_000, '猜猜'], [22_000, '答案是太阳'], [25_999, '答案是太阳'],
    ] as const) {
      seek(at)
      expect(seen()).not.toMatch(ART)
      await advance(100)
      expect(seen()).toContain(words)
      expect(slider.value).toBe(String(at))
    }
    seek(26_000)
    await advance(300)
    expect(seen()).toContain('猜画结束了')
    seek(9000)
    await advance(100)
    expect(seen()).toContain('答案是蜡烛')
    expect(get('tour-toggle').textContent).toBe('继续')
  })

  it('shows nothing while the scrubber is held, even when the network returns', async () => {
    const { advance, slider, seen, drawn } = open('guess')
    await toDrawing()
    slider.setPointerCapture = slider.releasePointerCapture = () => {}
    slider.hasPointerCapture = () => true
    const pointer = (type: string) => slider.dispatchEvent(new PointerEvent(type, { pointerId: 1, isPrimary: true, button: 0 }))
    pointer('pointerdown')
    expect(drawn()).toBe(false)
    slider.value = '9500'
    slider.dispatchEvent(new Event('input'))
    window.dispatchEvent(new Event('offline'))
    window.dispatchEvent(new Event('online'))
    await advance(1000)
    expect(seen()).toBe('松开后显示这一段。')
    pointer('pointerup')
    await advance(100)
    expect(seen()).toContain('答案是蜡烛')
  })

  it('stops an expired program for good: back to the campus, and only a new visit plays again', async () => {
    const { advance, observer, seen, get, until } = open('guess')
    await toDrawing()
    observer.expire()
    await until(() => seen().includes('这一期已经过期'), 3000)
    expect(seen()).toContain('现场，采样于')
    expect([get('progress').hidden, get('enter').hidden]).toEqual([true, false])
    await advance(5000)
    expect(seen()).not.toMatch(ART)
  })

  it('stops by its own clock too, even while paused', async () => {
    const { advance, seen, get } = open('guess')
    await toDrawing()
    get('tour-toggle').click()
    await advance(181_000)
    expect(seen()).toContain('这一期已经过期')
  })
})

describe('activities', () => {
  it('shows each place from the overview, closer, inside, and back, with one headcount and no names', async () => {
    const { advance, seen, until, get, requests } = open('day')
    await advance(300)
    expect(seen()).toContain('校园里正有活动')
    await until(() => !get('spot').hidden && seen().includes('先看小学部'))
    await until(() => get('camera').hasAttribute('data-close'))
    await until(inside)
    expect(seen()).toMatch(/小学部教室 · 上课8 位同学参加.*现场，采样于/)
    await advance(4000)
    expect(inside()).toBe(true)
    await until(() => !inside())
    expect(seen()).not.toMatch(/小学部|8 位/)
    await until(inside)
    expect(seen()).toContain('这里不显示聊天内容')
    await until(() => seen().includes('导览结束了'))
    await advance(20_000)
    expect(seen()).toContain('导览结束了')
    expect(requests.every((r) => r.route === 'environment')).toBe(true)
  })

  it('leaves an activity as soon as it has ended, and explains', async () => {
    const { advance, seen, until, observer } = open('lesson')
    await until(inside)
    observer.state.activities = observer.state.places = []
    await until(() => !inside(), 2600)
    expect(seen()).toContain('刚刚结束')
    expect(seen()).not.toContain('8 位')
    await until(() => seen().includes('导览结束了'), 3000)
    await advance(0)
  })

  it('keeps an emptied close-up empty while paused', async () => {
    const { advance, seen, until, observer, get } = open('lesson')
    await until(inside)
    get('tour-toggle').click()
    observer.state.activities = observer.state.places = []
    await advance(2600)
    expect(seen()).toMatch(/^这一处的活动画面已经撤下/)
    await advance(10_000)
    expect(seen()).toMatch(/^这一处的活动画面已经撤下/)
    get('tour-toggle').click()
    await advance(100)
    expect(seen()).toContain('刚刚结束')
  })

  it('survives one failed read, but not the deadline of the sample', async () => {
    const { advance, seen, until, hooks, get } = open('lesson')
    await until(inside)
    let failures = 0
    hooks.before = async () => (failures++ ? undefined : [503, { error: { code: 'SOURCE_DOWN' } }])
    await advance(4000)
    expect(failures).toBeGreaterThan(1)
    expect(inside()).toBe(true)
    hooks.before = async () => [503, { error: { code: 'SOURCE_DOWN' } }]
    await advance(4700)
    expect(inside()).toBe(false)
    expect(seen()).not.toMatch(/现场，采样于|8 位|结束/)
    expect(get('retry').hidden).toBe(false)
    hooks.before = undefined
    get('retry').click()
    await advance(100)
    expect(seen()).toContain('现场，采样于')
  })

  it('drops a sample older than the one on screen', async () => {
    const { advance, seen, until, observer, hooks } = open('lesson')
    await until(inside)
    let old: [number, unknown] | undefined
    hooks.before = async (_, __, answer) => void (old = answer())
    await until(() => !!old, 3000)
    observer.state.activities = observer.state.places = []
    hooks.before = undefined
    await until(() => !inside(), 3000)
    hooks.before = async () => old
    await advance(2500)
    expect(seen()).not.toContain('8 位')
  })

  it('stays with the framed building when the room picture is missing', async () => {
    page = open('lesson')
    vi.mocked(HTMLImageElement.prototype.decode).mockImplementation(function (this: HTMLImageElement) {
      return this.src.includes('/rooms/') ? Promise.reject(Error('404')) : Promise.resolve()
    })
    await page.until(() => page.seen().includes('室内图暂时看不到'))
    expect(inside()).toBe(false)
    expect(page.get('camera').hasAttribute('data-close')).toBe(true)
  })
})

describe('trouble', () => {
  it.each([
    ['down', '现场暂时读不到'],
    ['old', '还没有开放'],
  ])('never calls a campus it cannot read quiet (%s)', async (scenario, words) => {
    const { advance, seen, get } = open(scenario)
    await advance(300)
    expect(seen()).toContain(words)
    expect(seen()).not.toMatch(/安静|没有公开活动/)
    expect(get('retry').hidden).toBe(false)
  })

  it('names what is known when one source is out', async () => {
    const { advance, seen } = open('partial')
    await advance(300)
    expect(seen()).toMatch(/现场资料不完整.*广场和社团的现场暂时读不到.*不用再等/)
  })

  it('explains itself within 5 seconds when the school does not answer', async () => {
    const { advance, seen } = open('guess', () => new Promise(() => {}))
    await advance(4700)
    expect(seen()).toContain('没有回应')
  })

  it('asks an outdated page to come in again', async () => {
    const { advance, seen, get } = open('guess', async (route) =>
      route === 'current' ? [406, { error: { code: 'UNSUPPORTED_FORMAT' } }] : undefined,
    )
    await advance(300)
    expect(seen()).toContain('重新进入')
    expect(get('enter').hidden).toBe(false)
  })

  it('shows nothing offline and confirms everything again afterwards, still paused', async () => {
    const { advance, seen, get, drawn, requests } = open('guess')
    await toDrawing()
    get('tour-toggle').click()
    window.dispatchEvent(new Event('offline'))
    expect(drawn()).toBe(false)
    expect(seen()).toBe('网络已断开，联网后会自动重试。')
    window.dispatchEvent(new Event('online'))
    await advance(100)
    expect(drawn()).toBe(true)
    expect(requests.slice(-2).map((r) => r.route)).toEqual(['current', 'frame'])
    expect(get('tour-toggle').textContent).toBe('继续')
  })

  it('leaves no timer behind', async () => {
    const { dispose } = open('guess')
    await toDrawing()
    dispose()
    expect(vi.getTimerCount()).toBe(0)
  })
})
