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
/** The next answer about the campus arrives, and the clock stands still from then on. */
const news = async () => {
  const before = page.requests.length
  while (page.requests.length === before) await page.advance(10)
  await page.advance(0)
}
const lesson = { place: 'classroom', division: 'primary', kind: 'lesson', count: 8 }
/** Every button whose name is in the words has to be there to press. */
const offered = () => {
  for (const [name, button] of [['重新进入', 'enter'], ['重试', 'retry'], ['点“继续”', 'tour-toggle']]) {
    if (!page.seen().replaceAll('自动重试', '').includes(name)) continue
    const { hidden, disabled } = page.get<HTMLButtonElement>(button)
    expect([page.seen(), hidden, !!disabled]).toEqual([page.seen(), false, false])
  }
}
const ART = /蜡烛|太阳|小船|创作于|记录于|猜猜|看看这幅画/

describe('what the page is told of the tour', () => {
  it('that it is over, that dragging back takes it up again, and that leaving ends it', async () => {
    const told: boolean[] = []
    const { seek, get, advance } = open('guess', undefined, undefined, (on) => told.push(on))
    await toDrawing()
    get('tour-toggle').click()
    await advance(500)
    expect(told).toEqual([])
    get('exit').click()
    expect(told).toEqual([false])
    seek(3000)
    expect(told).toEqual([false, true])
    get('exit').click()
    expect(told).toEqual([false, true, false])
  })

  it('that a retry which starts it anew does, too', async () => {
    const told: boolean[] = []
    const { until, get, observer } = open('partial', undefined, undefined, (on) => told.push(on))
    await until(() => !get('retry').hidden)
    expect(told).toEqual([false])
    observer.state.missing = null
    get('retry').click()
    expect(told).toEqual([false, true])
  })
})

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
    expect(requests.every((r) => r.init.credentials === 'omit')).toBe(true)
    // `no-store` would make the browser ask for permission anew before each request that carries the access header.
    const signed = (r: (typeof requests)[number]) => new Headers(r.init.headers).has('X-Observer-Access')
    expect(new Set(requests.filter(signed).map((r) => r.route))).toEqual(new Set(['frame']))
    expect(requests.filter(signed).every((r) => (r.init.cache ?? 'default') === 'default')).toBe(true)
    expect(requests.filter((r) => !signed(r)).every((r) => r.init.cache === 'no-store')).toBe(true)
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

  const press = (type: string, key: string) =>
    page.slider.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true, cancelable: true }))

  it.each([true, false])('asks once for a key held down, and plays on only if it played before (%s)', async (played) => {
    const { advance, seen, get, drawn, frames, slider } = open('guess')
    await toDrawing()
    if (!played) get('tour-toggle').click()
    const before = frames().length
    for (let t = 0; t < 3500; t += 35) {
      press('keydown', 'ArrowRight')
      await advance(35)
      expect(drawn()).toBe(false)
    }
    expect(frames().length).toBe(before)
    expect(seen()).toBe('松开后显示这一段。')
    press('keydown', 'ArrowLeft')
    press('keyup', 'ArrowLeft')
    await advance(300)
    expect(frames().length).toBe(before + 1)
    expect(seen()).toContain('答案是太阳')
    expect(drawn()).toBe(true)
    const at = Number(slider.value)
    await advance(500)
    expect(Number(slider.value) > at).toBe(played)
  })

  it('forgets a held key when the viewer leaves, and asks for nothing offline', async () => {
    const { advance, seen, get, requests } = open('guess')
    await toDrawing()
    press('keydown', 'ArrowRight')
    window.dispatchEvent(new Event('offline'))
    press('keyup', 'ArrowRight')
    const before = requests.length
    await advance(1000)
    expect(requests.length).toBe(before)
    window.dispatchEvent(new Event('online'))
    await advance(100)
    expect(seen()).toContain('看看这幅画')
    press('keydown', 'ArrowRight')
    press('keyup', 'ArrowRight')
    get('exit').click()
    await advance(1000)
    expect(seen()).toContain('已退出导览')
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

  it('takes back the opening at once when everything ends, then looks afresh', async () => {
    const { advance, seen, until, observer, get } = open('lesson')
    await until(() => seen().includes('校园里正有活动'))
    observer.state.activities = observer.state.places = []
    await news()
    expect(seen()).toMatch(/活动刚刚结束.*教室和活动场所暂时没有同学/)
    expect(seen()).not.toContain('正有')
    await until(() => seen().includes('现在没有公开活动'), 3000)
    expect(get('tour-toggle').hidden).toBe(true)
    await advance(5000)
    expect(seen()).not.toContain('正有')
  })

  it('goes on to the drawings when the opening ends on a quiet night', async () => {
    const { seen, until, observer, drawn } = open('night')
    await until(() => seen().includes('校园里正有活动'))
    observer.state.activities = observer.state.places = []
    await until(() => seen().includes('校园里现在很安静'), 5000)
    await until(drawn, 6000)
  })

  it('leaves a neutral notice when everything ends during a paused opening', async () => {
    const { advance, seen, until, observer, get } = open('lesson')
    await until(() => seen().includes('校园里正有活动'))
    get('tour-toggle').click()
    observer.state.activities = observer.state.places = []
    await news()
    expect(seen()).toMatch(/^刚才的活动画面已经撤下。点“继续”/)
    offered()
    await advance(20_000)
    expect(seen()).toMatch(/^刚才的活动画面已经撤下/)
    get('tour-toggle').click()
    await until(() => seen().includes('现在没有公开活动'), 3000)
  })

  it.each([
    ['opening', () => page.seen().includes('校园里正有活动'), 'class'],
    ['close-up', inside, 'class'],
  ])('calls an activity whose source is lost unconfirmed, not over (%s)', async (_, there, source) => {
    const { seen, until, observer } = open('lesson')
    await until(there)
    observer.state.missing = source
    await news()
    expect(seen()).toContain('待确认')
    expect(seen()).not.toMatch(/结束|正有|8 位|正在上课/)
    await until(() => /教室的现场暂时读不到/.test(seen()) && !/待确认/.test(seen()), 5000)
  })

  it('goes on with what is still there when only the other source is lost during the opening', async () => {
    const { seen, until, observer } = open('day')
    await until(() => seen().includes('校园里正有活动'))
    observer.state.missing = 'club'
    await news()
    expect(seen()).toMatch(/校园里正有活动.*广场和社团的现场暂时读不到.*小学部教室有 8 人上课/)
    await until(inside)
  })

  it('has nothing of an ended activity on screen once the news is in', async () => {
    const { seen, until, observer } = open('lesson')
    await until(inside)
    observer.state.activities = observer.state.places = []
    await news()
    expect(inside()).toBe(false)
    expect(seen()).not.toMatch(/8 位|正在上课/)
  })

  it('only follows the count when people come and go', async () => {
    const { seen, until, observer } = open('lesson')
    await until(() => seen().includes('校园里正有活动'))
    observer.state.activities = [{ ...lesson, count: 7 }]
    await news()
    expect(seen()).toMatch(/校园里正有活动.*7 人上课/)
    await until(inside)
    observer.state.activities = [{ ...lesson, count: 5 }]
    await news()
    expect(inside()).toBe(true)
    expect(seen()).toMatch(/5 位同学参加.*5 位同学正在上课/)
    await until(() => seen().includes('导览结束了'))
  })

  it('starts a tour in the very picture that brings an activity to a quiet night', async () => {
    const { seen, until, observer } = open('guess')
    await until(() => seen().includes('校园里现在很安静'))
    observer.state.activities = [lesson]
    observer.state.places = [{ place: 'classroom', count: 8 }]
    await news()
    expect(seen()).toMatch(/校园里正有活动.*8 人上课/)
    expect(seen()).not.toContain('安静')
  })

  it.each([
    ['cannot be reached', async () => Promise.reject(Error('refused'))],
    ['does not answer', () => new Promise<never>(() => {})],
  ])('stays until its sample is over when the school %s, and no longer', async (_, silence) => {
    const { advance, seen, until, hooks, get } = open('lesson')
    await until(inside)
    get('tour-toggle').click()
    // One silent read changes nothing.
    let asked = 0
    hooks.before = () => (asked++ ? undefined : silence())
    await advance(8000)
    expect(asked).toBeGreaterThan(2)
    expect(inside()).toBe(true)
    // Taken 400 ms before its answer, good for 5 seconds, off the screen 100 ms early.
    await news()
    hooks.before = silence
    await advance(4400)
    expect(inside()).toBe(true)
    await advance(150)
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

describe('a drawing that runs out by itself', () => {
  it.each([
    ['look', 500, 900],
    ['question', 5000, 900],
    ['reveal', 10_500, 900],
    ['change from look to question', 2000, 1100],
    ['change from question to reveal', 8000, 1100],
  ])('gives way to the next within 3 seconds of its end (%s)', async (_, into, ms) => {
    const { advance, observer, seen, slider, until, drawn } = open('guess')
    await toDrawing()
    await advance(into)
    observer.lapse(0, ms)
    await advance(ms)
    expect(drawn()).toBe(false)
    await until(() => seen().includes('创作于 1月8日'), 3000)
    expect(Number(slider.value)).toBeGreaterThanOrEqual(13_000)
    expect(seen()).toContain('刚才那幅已不可用')
  })

  it('leads back to the campus when it was the last', async () => {
    const { advance, observer, seen, seek, until } = open('guess')
    await toDrawing()
    seek(17_000)
    await advance(300)
    observer.lapse(1, 1500)
    await advance(1500)
    await until(() => seen().includes('没有可以继续看的画了'), 3000)
    expect(seen()).toContain('现场，采样于')
  })

  it('leaves a neutral notice while paused, and a button to go on with', async () => {
    const { advance, observer, seen, get, frames } = open('guess')
    await toDrawing()
    get('tour-toggle').click()
    observer.lapse(0, 3000)
    await advance(3500)
    expect(seen()).toMatch(/^这幅画现在不可用/)
    offered()
    const asked = frames().length
    await advance(5000)
    expect(frames().length).toBe(asked)
    get('tour-toggle').click()
    await advance(300)
    expect(seen()).toContain('创作于 1月8日')
  })

  it('waits out a short permission before asking again, and gives up after the third', async () => {
    const { advance, seek, seen, get, hooks, requests, drawn } = open('guess')
    await toDrawing()
    get('tour-toggle').click()
    hooks.before = async (_, at, answer) => {
      const [status, body] = answer() as [number, { serverNow: number }]
      return [status, at === '3000' ? { ...body, validUntil: body.serverNow + 200, renewAfterMs: 100 } : body]
    }
    seek(4000)
    for (let t = 0; t < 700; t += 50) {
      await advance(50)
      expect(drawn()).toBe(false)
    }
    await advance(5000)
    expect(seen()).toContain('无法确认')
    const times = requests.filter((r) => r.at === '3000').map((r) => r.time)
    expect(times).toHaveLength(3)
    for (const i of [1, 2]) expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(250)
  })
})

describe('the campus after an outage', () => {
  const never = () => new Promise<never>(() => {})
  const down = async (): Promise<[number, unknown]> => [503, { error: { code: 'SOURCE_DOWN' } }]
  const live = () => page.seen().includes('现场，采样于')
  /** By itself the page asks three times in any five seconds at most. */
  const unhurried = () => {
    const times = page.requests.filter((r) => r.route === 'environment').map((r) => r.time)
    for (let i = 3; i < times.length; i++) expect(times[i] - times[i - 3]).toBeGreaterThanOrEqual(5000)
  }

  it.each([
    ['refuses', down],
    ['hangs', never],
  ])('is back within 3 seconds, whenever a school that %s recovers', async (_, broken) => {
    for (let at = 0; at < 2000; at += 250) {
      const { advance, until, hooks } = open('lesson')
      await until(live)
      hooks.before = broken
      await advance(35_000 + at)
      expect(live()).toBe(false)
      hooks.before = undefined
      await until(live, 3000)
      await advance(6000)
      unhurried()
      cleanUp(page)
    }
  })

  it('reads a school that takes 3 seconds to answer', async () => {
    const { until, advance } = open('lesson', async (_, __, answer) => {
      await new Promise((go) => setTimeout(go, 3000))
      return answer()
    })
    await until(live, 3500)
    await advance(10_000)
    unhurried()
  })

  it('asks anew at once when told to, although a request hangs', async () => {
    const { advance, get, hooks, requests, until } = open('lesson', never)
    await until(() => !get('retry').hidden && requests.length > 1 && !requests.at(-1)!.init.signal!.aborted)
    await advance(300)
    hooks.before = undefined
    const asked = requests.length
    get('retry').click()
    expect(requests.length).toBe(asked + 1)
    await advance(100)
    expect(live()).toBe(true)
  })

  it('keeps only the last request of ten presses, and nothing late replaces its answer', async () => {
    const late = Promise.withResolvers<void>()
    const hold = async (_: string, __: unknown, answer: () => [number, unknown]) => {
      const old = answer()
      await late.promise
      return old
    }
    const { advance, get, hooks, requests, until, observer, seen } = open('lesson', hold)
    hooks.deaf = true
    await until(() => !get('retry').hidden && requests.length > 1)
    await advance(300)
    const asked = requests.length
    for (let i = 0; i < 10; i++) {
      if (i === 9) {
        observer.state.activities = observer.state.places = []
        hooks.before = undefined
      }
      get('retry').click()
      expect(get('retry').hidden).toBe(false)
    }
    expect(requests.length).toBe(asked + 10)
    expect(requests.slice(0, -1).every((r) => r.init.signal!.aborted)).toBe(true)
    await advance(100)
    expect(seen()).toContain('现在没有公开活动')
    late.resolve()
    await advance(300)
    expect(seen()).toContain('现在没有公开活动')
    expect(seen()).not.toContain('8 人')
  })

  it('leaves the school alone for as long as it was told to', async () => {
    const { advance, get, hooks, requests, until } = open('lesson', async () => [429, {}])
    await advance(300)
    hooks.before = undefined
    for (let i = 0; i < 59; i++) {
      expect(get<HTMLButtonElement>('retry').disabled).toBe(true)
      get('retry').click()
      await advance(1000)
    }
    expect(requests).toHaveLength(1)
    await until(live, 3000)
  })

  it('does not go on asking a school without the observer', async () => {
    const { advance, get, observer, requests } = open('old')
    await advance(30_000)
    expect(requests).toHaveLength(1)
    observer.state.old = false
    get('retry').click()
    await advance(100)
    expect(live()).toBe(true)
  })

  it('reads again as soon as a sample is over that came just before its end', async () => {
    let asked = 0
    const { advance, requests } = open('lesson', async (_, __, answer) => {
      const [status, body] = answer() as [number, { serverNow: number }]
      return [status, asked++ ? body : { ...body, validUntil: body.serverNow + 80 }]
    })
    await advance(250)
    expect(requests).toHaveLength(2)
    expect(live()).toBe(true)
  })

  it('follows a campus with one source missing without a gap', async () => {
    const { advance, until } = open('partial')
    await until(live)
    for (let t = 0; t < 10_000; t += 50) {
      await advance(50)
      expect(live()).toBe(true)
    }
  })
})

describe('an interrupted close-up', () => {
  type Body = { serverNow: number; validUntil: number }
  /** The timetable changes in `ms`: no sample outlasts that, and the first one after it takes `slow` to come. */
  const cut = (ms: number, slow = 200) => {
    const now = () => (page.observer.answer('environment', new URLSearchParams())[1] as Body).serverNow
    const end = now() + ms
    page.hooks.before = async (_, __, answer) => {
      const wait = now() < end ? 0 : end + 50 + slow - now()
      // An answer that took this long would hardly last. The next request brings one.
      if (wait > 2000) return new Promise(() => {})
      if (wait > 0) await new Promise((go) => setTimeout(go, wait))
      const [status, body] = answer() as [number, Body]
      return [status, body.serverNow < end ? { ...body, validUntil: Math.min(body.validUntil, end) } : body]
    }
  }
  /** How long it stays as it is now. */
  const lasts = async (what: () => boolean) => {
    let ms = 0
    for (; what() && ms < 20_000; ms += 50) await page.advance(50)
    return ms
  }
  const outside = () => !inside()
  /** The camera moves in; the close-up is a second away. */
  const toRoom = () => page.until(() => page.get('camera').hasAttribute('data-close'))

  it('starts over with at least 3 seconds', async () => {
    const { until, seen } = open('lesson')
    await toRoom()
    cut(3000)
    await until(inside)
    expect(await lasts(inside)).toBeLessThan(2100)
    expect(await lasts(outside)).toBeLessThan(600)
    expect(await lasts(inside)).toBeGreaterThanOrEqual(3000)
    await until(() => seen().includes('导览结束了'), 3000)
  })

  it('is over when the activity is', async () => {
    const { until, seen, observer } = open('lesson')
    await toRoom()
    cut(3000)
    await until(inside)
    await until(outside)
    observer.state.activities = observer.state.places = []
    await until(() => seen().includes('这里的活动刚刚结束'), 1000)
    for (let t = 0; t < 5000; t += 50) {
      await page.advance(50)
      expect(inside()).toBe(false)
    }
    expect(seen()).toContain('导览结束了')
  })

  it.each([300, 3000])('leaves four places, each interrupted once for %s ms, well within a minute', async (blank) => {
    const { until, seen } = open('crowded')
    for (let stop = 0; stop < 4; stop++) {
      await toRoom()
      // Off 100 ms before the end, asked for again 50 ms after it.
      cut(5200, blank - 150)
      await until(inside)
      await until(outside)
      const gone = await lasts(outside)
      expect(gone).toBeGreaterThan(blank - 100)
      expect(gone).toBeLessThan(blank + 200)
      expect(await lasts(inside)).toBeGreaterThanOrEqual(3000)
    }
    await until(() => seen().includes('导览结束了'), 3000)
    expect(performance.now()).toBeLessThan(60_000)
  })

  it('stays whole while the other source is missing', async () => {
    const { until, observer } = open('lesson')
    observer.state.missing = 'club'
    await until(inside)
    expect(await lasts(inside)).toBeGreaterThanOrEqual(4400)
  })
})

describe('the minute a tour has', () => {
  const live = () => page.seen().includes('现场，采样于')
  const over = () => page.get('exit').hidden && page.get('tour-toggle').hidden
  const never = () => new Promise<never>(() => {})
  /** Runs until the tour is over: every stay in a room, and the time without a sample in between. */
  const toTheEnd = async (ms = 60_000) => {
    const stays: number[] = []
    let blank = 0
    for (let was = false; !over() && performance.now() < ms; ) {
      await page.advance(50)
      const now = inside()
      if (now && !was) stays.push(0)
      if (now) stays[stays.length - 1] += 50
      if (!live()) blank += 50
      was = now
    }
    expect(over()).toBe(true)
    return { stays, blank }
  }

  it.each([0, 100, 200, 250, 300].flatMap((delay) => [[delay, 0], [delay, 40]]))(
    'is plenty with one source missing: a whole close-up without a gap, answers taking %s ms and up to %s more',
    async (delay, jitter) => {
      const { until, seen, requests } = open('single', undefined, { delay, jitter })
      await until(live)
      const { stays, blank } = await toTheEnd()
      expect(blank).toBe(0)
      expect(stays).toHaveLength(1)
      expect(stays[0]).toBeGreaterThanOrEqual(4400)
      expect(performance.now()).toBeLessThan(12_000)
      expect(seen()).toContain('导览结束了')
      const times = requests.map((r) => r.time)
      for (let i = 12; i < times.length; i++) expect(times[i] - times[i - 12]).toBeGreaterThanOrEqual(5000)
    },
  )

  it.each([1200, 2300, 3000])('ends it although the campus is cut off every %s ms', async (cut) => {
    const { seen, until } = open('crowded', undefined, { cut, delay: 100 })
    await until(live)
    await toTheEnd()
    await until(live, 3000)
    expect(seen()).toContain('导览结束了')
  })

  it.each([1200, 2300, 3000])('ends it without a sample too, and offers to try again (%s)', async (cut) => {
    const { seen, until, hooks, get, advance } = open('crowded', undefined, { cut, delay: 100 })
    await advance(45_000)
    expect(over()).toBe(false)
    hooks.before = never
    await toTheEnd()
    expect(live()).toBe(false)
    expect(seen()).toMatch(/重试|没有回应/)
    expect([get('retry').hidden, get<HTMLButtonElement>('retry').disabled]).toEqual([false, false])
    hooks.before = undefined
    get('retry').click()
    await until(live, 1000)
    expect(seen()).toContain('导览结束了')
  })

  it('ends a quiet introduction that hardly ever shows', async () => {
    open('guess', async (_, __, answer) => {
      const [status, body] = answer() as [number, { serverNow: number }]
      return [status, 'validUntil' in body ? { ...body, validUntil: body.serverNow + 250 } : body]
    })
    await page.advance(50_000)
    expect(over()).toBe(false)
    await toTheEnd()
  })

  it.each([
    ['paused', () => page.get('tour-toggle').click(), () => page.get('tour-toggle').click()],
    ['offline', () => window.dispatchEvent(new Event('offline')), () => window.dispatchEvent(new Event('online'))],
    [
      'hidden',
      () => {
        vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
        document.dispatchEvent(new Event('visibilitychange'))
      },
      () => {
        vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
        document.dispatchEvent(new Event('visibilitychange'))
      },
    ],
  ])('stands still while the page is %s', async (_, leave, back) => {
    const { until, advance, seen } = open('day')
    await until(inside)
    await advance(1000)
    leave()
    await advance(90_000)
    back()
    await until(inside, 1000)
    const { stays } = await toTheEnd(120_000)
    expect(stays).toHaveLength(2)
    expect(Math.min(...stays)).toBeGreaterThanOrEqual(3000)
    expect(seen()).toContain('导览结束了')
  })

  it('does not go to another place with less than 6 seconds left', async () => {
    const { until, advance, hooks, seen } = open('crowded')
    await until(inside)
    hooks.before = async () => [503, { error: { code: 'SOURCE_DOWN' } }]
    await until(() => !inside(), 3000)
    // Back in time to leave the first place with some 4 seconds left.
    await advance(51_500 - performance.now())
    hooks.before = undefined
    await until(inside, 3000)
    while (!over()) {
      await advance(50)
      expect(seen()).not.toContain('接着看')
    }
    expect(seen()).toContain('导览结束了')
    expect(performance.now()).toBeGreaterThan(53_000)
    expect(performance.now()).toBeLessThan(58_000)
  })

  it('begins with the first sample when there was none for more than a minute', async () => {
    const { advance, hooks, until } = open('day', never)
    await advance(70_000)
    hooks.before = undefined
    await until(live, 3000)
    const { stays } = await toTheEnd(100_000)
    expect(stays).toHaveLength(2)
    expect(Math.min(...stays)).toBeGreaterThanOrEqual(4400)
  })
})

describe('an answer that does not confirm the campus', () => {
  type Body = { serverNow: number; sampledAt: number; sources: Record<string, { sampledAt: number }> }
  type Reply = (answer: () => [number, unknown]) => [number, unknown] | Response
  const error = (status: number, code: string): Reply => () => [status, { error: { code } }]
  const change = (what: (body: Body) => object): Reply => (answer) => [200, what(answer()[1] as Body)]
  /** A body that comes in part and then breaks off, or just stops. */
  const torn = (status: number, ends: boolean): Reply => () =>
    new Response(
      new ReadableStream({
        start(stream) {
          stream.enqueue(new TextEncoder().encode('{"schemaVersion":2,'))
          if (ends) stream.error(Error('broken off'))
        },
      }),
      { status },
    )
  const damaged = '收到的资料不完整，暂时无法展示，请稍后重试。'
  const gone = '校园现场暂时读不到，正在自动重试。'
  const replies: [name: string, reply: Reply, words: string][] = [
    ['503 POLICY_UNKNOWN', error(503, 'POLICY_UNKNOWN'), '暂时无法确认校园现场，正在自动重试。'],
    ['503 SOURCE_DOWN', error(503, 'SOURCE_DOWN'), gone],
    ['503 PROGRAM_PENDING', error(503, 'PROGRAM_PENDING'), gone],
    ['503 with an unknown code', error(503, 'MAINTENANCE'), damaged],
    ['503 without a body', () => new Response(null, { status: 503 }), damaged],
    ['503 whose body never ends', torn(503, false), damaged],
    ['500', () => new Response('oops', { status: 500 }), damaged],
    ['400', error(400, 'INVALID_POSITION'), damaged],
    ['a redirect', () => Response.error(), damaged],
    ['both sources missing', change((b) => ({
      ...b, sampledAt: null, validUntil: b.serverNow, state: 'down', places: [], activities: [],
      sources: { class: { state: 'unavailable', sampledAt: null }, club: { state: 'unavailable', sampledAt: null } },
    })), gone],
    ['both sources stale', change((b) => ({
      ...b, validUntil: b.serverNow, state: 'stale', places: [], activities: [],
      sources: { class: { state: 'stale', sampledAt: b.sampledAt }, club: { state: 'stale', sampledAt: b.sampledAt } },
    })), gone],
    ['a missing field', change(({ sources: _, ...b }) => b), damaged],
    ['no JSON', () => new Response('<html>'), damaged],
    ['an empty body', () => new Response(''), damaged],
    ['a body broken off', torn(200, true), damaged],
    ['429', () => new Response(null, { status: 429, headers: { 'Retry-After': '4' } }), '请求太频繁，请稍后重试。'],
    ['406', error(406, 'UNSUPPORTED_FORMAT'), '这一页的版本旧了，请重新进入。'],
    ['an old format', change((b) => ({ ...b, schemaVersion: 1 })), '这一页的版本旧了，请重新进入。'],
    ['404', () => new Response(null, { status: 404 }), '学校还没有开放校园观察员，可以先去校园实况看看。'],
    ['a newer sample already over', change((b) => ({ ...b, validUntil: b.serverNow + 50 })), '校园现场待确认，正在自动重试。'],
  ]
  const live = () => page.seen().includes('现场，采样于')
  const pause = () => page.get('tour-toggle').click()
  const closer = () => live() && page.get('camera').hasAttribute('data-close') && !inside()
  const says = (words: string) => () => page.seen().includes(words)
  const views: [name: string, scenario: string, reach: () => Promise<unknown>, back: () => boolean][] = [
    ['the overview', 'lesson', () => page.until(says('校园里正有活动')), live],
    ['the camera moving in', 'lesson', () => page.until(closer), closer],
    ['the close-up', 'lesson', () => page.until(inside), inside],
    ['the end', 'lesson', () => page.until(says('导览结束了'), 15_000), says('导览结束了')],
    ['the paused overview', 'lesson', async () => (await page.until(says('校园里正有活动')), pause()), says('校园里正有活动')],
    ['the paused close-up', 'lesson', async () => (await page.until(inside), pause()), inside],
    ['the opening at night', 'guess', () => page.until(says('校园里现在很安静')), says('校园里现在很安静')],
    ['the paused opening at night', 'guess', async () => (await page.until(says('校园里现在很安静')), pause()), says('校园里现在很安静')],
  ]
  const nothing = () => {
    for (const name of ['campus', 'room', 'art', 'kind', 'spot']) expect([name, !!page.get(name).closest('[hidden]')]).toEqual([name, true])
  }
  const campusReads = () => page.requests.filter((r) => r.route === 'environment').length

  describe.each(views)('over %s', (name, scenario, reach, back) => {
    it.each(replies)('takes it away at once and says why (%s)', async (kind, reply, words) => {
      const { advance, until, hooks, get, seen, frames, drawn } = open(scenario)
      await reach()
      const paused = name.includes('paused')
      hooks.before = async (route, _, answer) => (route === 'environment' ? reply(answer) : undefined)
      // The camera moves in for a second only, less than the time between two reads.
      if (name === 'the camera moving in') {
        get('retry').click()
        await advance(0)
      } else await news()
      if (kind === '503 whose body never ends') await advance(200)
      expect(seen()).toBe(words)
      nothing()
      const [outdated, closed, limited] = [words.includes('重新进入'), kind === '404', kind === '429']
      expect([get('enter').hidden, get('retry').hidden]).toEqual([!outdated, outdated])
      expect(get<HTMLButtonElement>('retry').disabled).toBe(limited)

      const asked = campusReads()
      for (let t = 0; t < 3500; t += 50) {
        await advance(50)
        expect([seen(), live(), inside(), drawn()]).toEqual([words, false, false, false])
      }
      expect(frames()).toEqual([])
      if (closed || limited) expect(campusReads()).toBe(asked)
      else expect(campusReads()).toBeGreaterThan(asked)

      hooks.before = undefined
      if (closed) get('retry').click()
      await until(back, 3000)
      expect(live()).toBe(true)
      if (paused) {
        expect(get('tour-toggle').textContent).toBe('继续')
        await advance(8000)
        expect(back()).toBe(true)
      }
    })
  })

  it('counts another reading of the sample on screen as neither news nor a refusal', async () => {
    const { until, hooks, advance } = open('lesson')
    await until(inside)
    pause()
    const { serverNow } = page.observer.answer('environment', new URLSearchParams())[1] as Body
    let old: Body | undefined
    hooks.before = async (_, __, answer) => void (old = answer()[1] as Body)
    await until(() => !!old, 3000)
    for (const [name, age] of [['the same', 0], ['an older', 500]] as const) {
      const sampledAt = old!.sampledAt - age
      hooks.before = async (_, __, answer) => {
        const body = answer()[1] as Body
        const source = { state: 'ok', sampledAt }
        return [200, { ...body, sampledAt, sources: { class: source, club: source }, validUntil: body.serverNow + 50 }]
      }
      await news()
      expect([name, inside()]).toEqual([name, true])
    }
    await advance(3000)
    expect(inside()).toBe(false)
    expect(serverNow).toBeLessThan(old!.serverNow)
  })

  it('lets nothing asked for earlier bring the campus back, but anything asked for later', async () => {
    const { until, hooks, advance, seen } = open('lesson')
    hooks.deaf = true
    await until(inside)
    pause()
    const waiting: { answer: () => [number, unknown]; give: (a: [number, unknown]) => void }[] = []
    hooks.before = (_, __, answer) => new Promise((give) => waiting.push({ answer, give }))
    await until(() => waiting.length === 3, 8000)
    expect(seen()).toContain('待确认')
    const [first, second, third] = waiting
    const good = first.answer()
    second.give([503, { error: { code: 'POLICY_UNKNOWN' } }])
    await advance(0)
    first.give([200, { ...(good[1] as object) }])
    await advance(50)
    expect(seen()).toBe('暂时无法确认校园现场，正在自动重试。')
    third.give(third.answer())
    await advance(50)
    expect(inside()).toBe(true)
  })

  it('stays with a 404 when a request that was sent later is not heard', async () => {
    const { until, hooks, advance, seen, requests } = open('lesson')
    await until(inside)
    pause()
    const waiting: ((a: Response) => void)[] = []
    hooks.before = () => new Promise((give) => waiting.push(give))
    await until(() => waiting.length === 2, 8000)
    waiting[0](new Response(null, { status: 404 }))
    const asked = requests.length
    await advance(20_000)
    expect(requests.length).toBe(asked)
    expect(seen()).toContain('还没有开放校园观察员')
  })

  it('does so while the sample is still good', async () => {
    const { until, hooks, advance, seen } = open('lesson')
    hooks.deaf = true
    await until(inside)
    pause()
    await news()
    const waiting: { good: [number, unknown]; give: (a: [number, unknown]) => void }[] = []
    hooks.before = (_, __, answer) => new Promise((give) => waiting.push({ good: answer(), give }))
    await until(() => waiting.length === 1)
    await until(() => waiting.length === 2)
    expect(inside()).toBe(true)
    waiting[1].give([503, { error: { code: 'SOURCE_DOWN' } }])
    await advance(0)
    expect(seen()).toBe(gone)
    waiting[0].give(waiting[0].good)
    await advance(50)
    expect(seen()).toBe(gone)
  })

  it.each([
    ['503', () => [503, { error: { code: 'POLICY_UNKNOWN' } }] as [number, unknown]],
    ['429', () => new Response(null, { status: 429, headers: { 'Retry-After': '1' } })],
  ])('starts the close-up over once the campus is back, and leaves the school its peace (%s)', async (_, reply) => {
    const { until, hooks, advance, requests, seen } = open('lesson')
    await until(inside)
    hooks.before = async () => reply()
    await advance(12_000)
    hooks.before = undefined
    await until(inside, 3000)
    await advance(2900)
    expect(inside()).toBe(true)
    await until(says('导览结束了'), 3000)
    const times = requests.map((r) => r.time)
    for (let i = 3; i < times.length; i++) expect(times[i] - times[i - 3]).toBeGreaterThanOrEqual(5000)
    expect(seen()).toContain('8 人上课')
  })

  it('leads away from an activity that ended meanwhile, also when paused', async () => {
    const { until, hooks, observer, seen, get } = open('lesson')
    await until(inside)
    pause()
    hooks.before = async () => [503, { error: { code: 'SOURCE_DOWN' } }]
    await news()
    observer.state.activities = observer.state.places = []
    hooks.before = undefined
    await until(() => seen().startsWith('这一处的活动'), 3000)
    expect(get('tour-toggle').textContent).toBe('继续')
  })

  it('says which drawings it cannot be sure of before there is one', async () => {
    for (const [code, words] of [
      ['POLICY_UNKNOWN', '暂时无法确认哪些画可以公开，请稍后重试。'],
      ['INVALID_POSITION', damaged],
    ]) {
      const status = code === 'POLICY_UNKNOWN' ? 503 : 400
      open('guess', async (route) => (route === 'current' ? [status, { error: { code } }] : undefined))
      await page.advance(300)
      expect(page.seen()).toContain(words)
      expect(page.get('campus').hidden).toBe(false)
      cleanUp(page)
    }
    open('guess')
  })
})

describe('the title of a night without activities', () => {
  const people = { places: [{ place: 'library', count: 2 }] }
  it.each([
    ['before the drawings', 'guess', /./],
    ['without drawings', 'empty', /没有可以看的画/],
    ['when the drawings cannot be read', 'pending', /画还在准备/],
  ])('calls the campus quiet only when nobody is about (%s)', async (_, scenario, line) => {
    for (const [state, title, other] of [
      [{}, '校园里现在很安静', '现在没有公开活动'],
      [people, '现在没有公开活动', '很安静'],
    ] as const) {
      const { advance, seen } = open(scenario, undefined, state)
      await advance(300)
      expect(seen()).toContain(title)
      expect(seen()).not.toContain(other)
      expect(seen()).toMatch(line)
      if (state === people && scenario !== 'pending') expect(seen()).toContain('图书馆还有 2 人')
      cleanUp(page)
    }
    open('guess')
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

  const older = (body: unknown) => ({ ...(body as object), schemaVersion: 1 })
  it.each([
    ['environment', 'environment', 0],
    ['current', 'current', 0],
    ['frame', 'frame', 0],
    ['current, coming back', 'current', 1],
  ])('knows an answer in another format from a damaged one (%s)', async (_, route, drawnFirst) => {
    for (const [change, words, button, other] of [
      [older, '版本旧了', 'enter', 'retry'],
      [({ ...body }: Record<string, unknown>) => (delete body.schemaVersion, body), '版本旧了', 'enter', 'retry'],
      [(body: object) => ({ ...body, extra: 1 }), '资料不完整', 'retry', 'enter'],
      [() => [], '资料不完整', 'retry', 'enter'],
    ] as [(body: never) => unknown, string, string, string][]) {
      const spoil = async (asked: string, __: unknown, answer: () => [number, unknown]) => {
        const [status, body] = answer()
        return [status, asked === route ? change(body as never) : body] as [number, unknown]
      }
      const { seen, until, hooks, get, advance, drawn } = open('guess', drawnFirst ? undefined : spoil)
      if (drawnFirst) {
        await toDrawing()
        hooks.before = spoil
        window.dispatchEvent(new Event('offline'))
        window.dispatchEvent(new Event('online'))
      }
      await until(() => seen().includes(words), 5000 + (route === 'frame' ? 4000 : 0))
      expect([get(button).hidden, get(other).hidden, drawn()]).toEqual([false, true, false])
      offered()
      await advance(0)
      cleanUp(page)
    }
    open('guess')
  })

  it('says at once that the format has changed, and goes on when it has changed back', async () => {
    const { seen, until, hooks, get, advance } = open('lesson')
    await until(inside)
    hooks.before = async (_, __, answer) => {
      const [status, body] = answer()
      return [status, older(body)]
    }
    await news()
    expect(seen()).toBe('这一页的版本旧了，请重新进入。')
    await advance(10_000)
    expect(seen()).toBe('这一页的版本旧了，请重新进入。')
    expect(get('retry').hidden).toBe(true)
    hooks.before = undefined
    page.observer.state.missing = 'both'
    await until(() => seen().includes('现场暂时读不到'), 15_000)
    expect([get('enter').hidden, get('retry').hidden]).toEqual([true, false])
    page.observer.state.missing = null
    await until(() => seen().includes('现场，采样于'), 15_000)
  })

  it('always has the button its last words speak of', async () => {
    const campus = {
      quiet: {},
      active: { activities: [lesson], places: [{ place: 'classroom', count: 8 }] },
      partial: { missing: 'club' },
      down: { missing: 'both' },
    }
    const endings: [string, () => Promise<unknown>][] = [
      ['pending', async () => {}],
      ['partial', async () => {}],
      ['empty', async () => {}],
      ['sitting', async () => {}],
      ['lesson', () => page.until(() => page.seen().includes('导览结束了'), 15_000)],
      ['guess', async () => (await toDrawing(), page.get('exit').click())],
      ['guess', async () => (await toDrawing(), page.observer.expire(), await page.advance(2000))],
      ['one', async () => (await toDrawing(), page.observer.revoke(0), await page.advance(2000))],
    ]
    for (const [scenario, reach] of endings) {
      open(scenario)
      await page.advance(300)
      await reach()
      await page.advance(300)
      expect(page.get('tour-toggle').hidden).toBe(true)
      for (const [name, change] of Object.entries(campus)) {
        Object.assign(page.observer.state, { activities: [], places: [], missing: null, ...change })
        await page.advance(name === 'down' ? 7000 : 4000)
        offered()
      }
      cleanUp(page)
    }
    open('guess')
  })

  it('offers what helps: in again for new activity, another try for a lost source', async () => {
    const { seen, until, get, advance, observer } = open('pending')
    await advance(300)
    observer.state.activities = [lesson]
    await until(() => seen().includes('校园里有活动了'))
    expect([get('enter').hidden, get('retry').hidden]).toEqual([false, true])
    cleanUp(page)

    for (const [scenario, ended] of [
      ['sitting', '现在没有公开活动'],
      ['empty', '没有可以看的画'],
      ['lesson', '导览结束了'],
    ]) {
      const later = open(scenario)
      await later.until(() => later.seen().includes(ended), 15_000)
      expect(later.get('retry').hidden).toBe(true)
      later.observer.state.missing = 'club'
      await later.until(() => later.seen().includes('可以重试'))
      expect(later.get('retry').hidden).toBe(false)
      later.observer.state.missing = null
      later.get('retry').click()
      await later.advance(50)
      expect(later.seen()).toContain(ended)
      expect(later.get('retry').hidden).toBe(true)
      cleanUp(page)
    }
    open('guess')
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
    expect(requests.slice(-2).map((r) => [r.route, r.init.cache ?? 'default'])).toEqual([['current', 'default'], ['frame', 'default']])
    expect(get('tour-toggle').textContent).toBe('继续')
  })

  it('leaves no timer behind', async () => {
    const { dispose } = open('guess')
    await toDrawing()
    dispose()
    expect(vi.getTimerCount()).toBe(0)
  })
})
