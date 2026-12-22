// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mountObserver } from '../../src/lib/observer/player'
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
