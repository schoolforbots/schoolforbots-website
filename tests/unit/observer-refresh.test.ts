// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mountObserver } from '../../src/lib/observer/player'
import * as scene from '../../src/lib/observer/scene'
import { sample } from '../../scripts/mock-observer.mjs'

let dispose: (() => void) | undefined
const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms)
const get = (k: string) => document.querySelector<HTMLElement>(`[data-${k}]`)!
const button = () => get('retry') as HTMLButtonElement
const seek = (ms: number) => {
  const bar = document.querySelector('input')!
  bar.value = String(ms)
  bar.dispatchEvent(new Event('input'))
}
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] })
  document.body.innerHTML = `<section><div data-landscape></div><div data-art hidden></div><div data-skeleton hidden></div></section>
 <span data-kind></span><span data-date></span><span data-time></span><button data-retry hidden></button><a data-enter></a>
 <p data-message></p><a data-tour-enroll></a><div data-controls><button data-tour-toggle></button><input type="range"></div>
 <p><span data-tour-caption></span><span data-narration></span></p>`
})
afterEach(() => {
  dispose?.()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})
type Reply = { ttl?: number; delay?: number; count?: number; limit?: number }
async function start(reply: (at: number, index: number) => Reply, end = false) {
  const calls: number[] = [],
    routes: string[] = []
  let active = 0,
    maxActive = 0
  const clock = Date.UTC(2026, 11, 2)
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    const route = url.pathname.split('/').pop()!
    routes.push(route)
    if (route !== 'environment') {
      const [status, data] = sample(
        end ? 'day' : 'empty',
        route,
        url.searchParams,
        new Headers(init.headers).get('X-Observer-Access'),
      )
      return Response.json(data, { status: Number(status) })
    }
    const at = performance.now()
    const { ttl = 500, delay = 0, count = 1, limit } = reply(at, calls.length)
    calls.push(at)
    active++
    maxActive = Math.max(maxActive, active)
    const now = clock + at
    // Resolve even after cancellation so obsolete callbacks cannot pass merely by relying on fetch abort.
    if (delay) await new Promise((r) => setTimeout(r, delay))
    active--
    if (limit) return Response.json({}, { status: 429, headers: { 'Retry-After': String(limit) } })
    const ok = { state: 'ok', sampledAt: now }
    return Response.json({
      schemaVersion: 1,
      state: 'active',
      serverNow: now,
      sampledAt: now,
      validUntil: now + ttl,
      sources: { class: ok, club: ok },
      places: [{ place: 'square', count }],
    })
  })
  dispose = mountObserver(document.body)
  await advance(0)
  if (end) {
    seek(15000)
    await advance(0)
  }
  return { calls, routes, peak: () => maxActive }
}
function empty() {
  for (const k of ['time', 'tour-caption', 'narration', 'date']) expect(get(k).textContent).toBe('')
  expect(get('kind').hidden).toBe(true)
  expect(get('landscape').childElementCount).toBe(0)
}
function unavailable() {
  empty()
  expect(get('skeleton').hidden).toBe(true)
  expect(get('landscape').parentElement!.hasAttribute('aria-busy')).toBe(false)
  expect(get('message').hidden).toBe(false)
  expect(get('message').textContent).toContain('现场暂时不可用')
  expect(button().hidden).toBe(true)
}
it.each([false, true])('announces expired arrivals once until a fresh snapshot, end=%s', async (end) => {
  const { calls, peak } = await start((_, i) => {
    if (i === 3) return { ttl: 150, delay: 100, count: 4 }
    return { ttl: 350, delay: i === 0 ? 350 : 400, count: 99 }
  }, end)
  await advance(349)
  expect(get('skeleton').hidden).toBe(false)
  expect(get('message').hidden).toBe(true)
  await advance(1)
  unavailable()
  const notice = get('message').firstChild
  await advance(899)
  unavailable()
  expect(get('message').firstChild).toBe(notice)
  expect(calls).toEqual([0, 350, 750, 1150])
  expect(peak()).toBe(1)
  await advance(1)
  expect(get('message').hidden).toBe(true)
  expect(get('message').textContent).toBe('')
  expect(get('narration').textContent).toContain('广场 4 人')
  await advance(49)
  expect(get('landscape').childElementCount).toBe(1)
  await advance(1)
  empty()
})
it.each([false, true])('keeps a valid scene until its deadline, then reports repeated expiry, end=%s', async (end) => {
  await start((_, i) => (i ? { ttl: 500, delay: 500, count: 99 } : { ttl: 1000 }), end)
  await advance(999)
  expect(get('narration').textContent).toContain('广场 1 人')
  expect(get('message').hidden).toBe(true)
  await advance(1)
  unavailable()
  const notice = get('message').firstChild
  await advance(1100)
  unavailable()
  expect(get('message').firstChild).toBe(notice)
  if (end) {
    // happy-dom does not decode the episode background. Exercise the real request and generation change.
    vi.spyOn(scene, 'landscape').mockResolvedValue(document.createElementNS('http://www.w3.org/2000/svg', 'svg'))
    seek(0)
    await advance(500)
    expect(get('kind').textContent).toBe('白天观察')
    expect(get('message').hidden).toBe(true)
  }
})
it('does not replace a still-valid scene with an expired refresh or extend its deadline', async () => {
  await start((_, i) => (i ? { ttl: 80, delay: 150, count: 99 } : { ttl: 1000 }))
  await advance(999)
  expect(get('narration').textContent).toContain('广场 1 人')
  expect(get('message').hidden).toBe(true)
  await advance(1)
  unavailable()
})
it('replaces the automatic retry notice with manual backoff on a 429', async () => {
  const { calls, routes } = await start((_, i) =>
    i === 0 ? { ttl: 50, delay: 100 } : i === 1 ? { limit: 2 } : { count: 3 },
  )
  await advance(100)
  unavailable()
  await advance(150)
  expect(get('message').textContent).toContain('请求太频繁')
  expect(button().hidden).toBe(false)
  expect(button().disabled).toBe(true)
  await advance(2000)
  expect(calls).toEqual([0, 250])
  expect(button().disabled).toBe(false)
  button().click()
  await advance(0)
  expect(routes.slice(-2)).toEqual(['current', 'environment'])
  expect(get('narration').textContent).toContain('广场 3 人')
})
it.each([false, true])('bounds successive half-second expiries without a refresh spiral, end=%s', async (end) => {
  const { calls } = await start((t) => ({ ttl: 500 - (t % 500) }), end)
  await advance(5100)
  expect(calls.length).toBeGreaterThanOrEqual(10)
  expect(calls.filter((t) => t < 5000).length).toBeLessThanOrEqual(20)
  expect(calls.slice(1).every((t, i) => t - calls[i] >= 250)).toBe(true)
  expect(get('narration').textContent).toContain('广场 1 人')
})
it('does not halve repeatedly when several reads have the same absolute cutoff', async () => {
  const { calls } = await start((t) => ({ ttl: 4000 - (t % 4000) }))
  await advance(4001)
  expect(calls.filter((t) => t < 4000).length).toBeLessThanOrEqual(2)
  expect(calls.at(-1)).toBeGreaterThanOrEqual(4000)
})
it('clears at a sub-250ms deadline and retries without user input', async () => {
  const { calls } = await start((_, i) => (i ? { count: 2 } : { ttl: 90 }))
  await advance(89)
  expect(get('narration').textContent).toContain('广场 1 人')
  await advance(1)
  empty()
  expect(button().hidden).toBe(true)
  await advance(159)
  expect(calls).toEqual([0])
  await advance(1)
  expect(get('narration').textContent).toContain('广场 2 人')
})
it('keeps a single new request alive across the previous deadline', async () => {
  const { calls } = await start((_, i) => (i ? { ttl: 1200, delay: 750, count: 3 } : { ttl: 1000 }))
  await advance(1050)
  empty()
  expect(calls).toEqual([0, 500])
  await advance(200)
  expect(get('narration').textContent).toContain('广场 3 人')
})
it('skips a response that expired in transit but continues polling', async () => {
  const { calls } = await start((_, i) => (i ? { count: 4 } : { ttl: 80, delay: 170 }))
  await advance(200)
  empty()
  await advance(100)
  expect(calls).toEqual([0, 250])
  expect(get('narration').textContent).toContain('广场 4 人')
})
it('drops old generations across hide, recovery and an online event', async () => {
  const { calls } = await start((_, i) => (i ? { count: 2, ttl: 3000 } : { delay: 350, count: 9 }))
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  await advance(50)
  document.dispatchEvent(new Event('visibilitychange'))
  hidden.mockReturnValue(false)
  document.dispatchEvent(new Event('visibilitychange'))
  window.dispatchEvent(new Event('online'))
  await advance(400)
  expect(calls).toEqual([0, 250])
  expect(get('narration').textContent).toContain('广场 2 人')
})
it('does not restore a late environment after scrubbing back into the episode', async () => {
  const { calls, routes } = await start(() => ({ delay: 600 }), true)
  await advance(40)
  seek(6000)
  await advance(1200)
  expect(routes).toContain('frame')
  expect(calls).toEqual([0])
  expect(get('narration').textContent).not.toContain('广场')
  expect(get('kind').textContent).not.toBe('现场')
})
it('honors a readable Retry-After across the display deadline and retries via current', async () => {
  const { calls, routes } = await start((_, i) => (i === 1 ? { delay: 620, limit: 2 } : { ttl: 1000 }))
  await advance(1120)
  empty()
  expect(button().disabled).toBe(true)
  await advance(1999)
  window.dispatchEvent(new Event('online'))
  button().click()
  expect(calls).toEqual([0, 500])
  await advance(1)
  expect(button().disabled).toBe(false)
  expect(calls).toEqual([0, 500])
  button().click()
  await advance(0)
  expect(routes.slice(-2)).toEqual(['current', 'environment'])
  expect(get('narration').textContent).toContain('广场 1 人')
})

it.each([500, 600])(
  'discards a 500 ms HTTP 200 snapshot after %i ms in flight without reviving the old one',
  async (delay) => {
    const { calls, peak } = await start((_, i) => {
      const lag = i === 1 ? delay : i === 2 ? 100 : 0
      return { ttl: i === 1 ? 500 : 1000, delay: lag, count: i === 1 ? 99 : i + 1 }
    })
    const observed: string[] = []
    const changes = new MutationObserver((records) => {
      for (const m of records) for (const n of m.addedNodes) observed.push(n.textContent ?? '')
    })
    changes.observe(document.body, { childList: true, subtree: true })
    try {
      await advance(999)
      expect(get('narration').textContent).toContain('广场 1 人')
      await advance(1)
      empty()
      await advance(delay - 500 + 99)
      empty()
      expect(calls).toEqual([0, 500, 500 + delay])
      expect(peak()).toBe(1)
      await advance(1)
      expect(get('narration').textContent).toContain('广场 3 人')
      expect(observed.join('')).not.toContain('广场 99 人')
    } finally {
      changes.disconnect()
    }
  },
)
