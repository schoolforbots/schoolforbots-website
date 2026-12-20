// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mountLivePage } from '../../../src/lib/live/live-mount'
import { LiveMap } from '../../../src/lib/live/map'
import { mountCampusStage } from '../../../src/lib/live/stage'
import { anon, snapshot, start } from './snapshot-fixture'

const stops: (() => void)[] = []
const frame = () => document.querySelector<HTMLElement>('[data-live-frame]')!
const flush = () => vi.advanceTimersByTimeAsync(0)

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(start)
  vi.stubGlobal('fetch', vi.fn(async (url: string) => Response.json(url.endsWith('/v1/live') ? snapshot(Date.now() - start) : {})))
  history.replaceState(null, '', '/live/')
  document.body.innerHTML = `<main data-live-page>
    <div data-live-status><span></span></div><div data-live-count></div><p data-channel-note></p><a data-archive></a><nav data-choices></nav>
    <div data-live-frame>
      <div class="map-scroll"><div data-live-map><div data-live-camera><div data-live-stage>
        <img class="scene" alt="" /><div data-live-labels></div><div data-live-figures></div>
      </div></div></div></div>
      <div data-live-find><input/><ul data-find-list hidden></ul></div><div data-live-find-result></div>
      <a href="#art" data-link>美术社</a>
    </div>
    <section data-live-timeline></section><div data-club-card="library"><div data-club-body></div></div>
  </main>`
})

afterEach(() => {
  for (const stop of stops.splice(0)) stop()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

it('shares the rendered snapshot, falls back to the hall and moves without history or extra reads', async () => {
  const render = vi.spyOn(LiveMap.prototype, 'render')
  const onScene = vi.fn()
  const { map, dispose } = mountCampusStage(frame(), { initial: { kind: 'table', tableId: 'gone' }, onScene })
  stops.push(dispose)
  await flush()
  expect(map.currentView).toEqual({ kind: 'hall', page: 1 })
  expect(onScene.mock.calls[0][0]).toBe(render.mock.calls[0][0])
  const count = history.length
  const move = map.go({ kind: 'plaza' })
  await vi.advanceTimersByTimeAsync(3000)
  await move
  expect(map.currentView.kind).toBe('plaza')
  expect(map.stageEl.querySelectorAll('.figure')).toHaveLength(1)
  expect(history.length).toBe(count)
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('settles a cancelled move and drops old effects, input handlers and callbacks on remount', async () => {
  const resize = vi.spyOn(ResizeObserver.prototype, 'disconnect')
  const old = mountCampusStage(frame())
  stops.push(old.dispose)
  await flush()
  const move = old.map.go({ kind: 'art' })
  expect(old.map.busy).toBe(true)
  const navigate = vi.fn()
  const next = mountCampusStage(frame(), { navigate })
  stops.push(next.dispose)
  old.dispose()
  await move
  await flush()
  expect(resize).toHaveBeenCalledTimes(2)
  expect(old.map.busy).toBe(false)
  expect(frame().querySelectorAll('.room-title')).toHaveLength(1)
  expect(next.map.currentView.kind).toBe('campus')
  frame().querySelector<HTMLElement>('[data-link]')!.click()
  expect(navigate).toHaveBeenCalledExactlyOnceWith('#art')
  next.dispose()
  await vi.advanceTimersByTimeAsync(6000)
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(frame().querySelector('.figure, .room-title, .figure-card')).toBeNull()
  expect(vi.getTimerCount()).toBe(0)
})

it('discards a response that arrives after a new stage took over the same frame', async () => {
  let finish!: (r: Response) => void
  vi.mocked(fetch).mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  const stale = vi.fn()
  const first = mountCampusStage(frame(), { onScene: stale })
  const second = mountCampusStage(frame(), { initial: { kind: 'library' } })
  stops.push(first.dispose, second.dispose)
  await flush()
  finish(Response.json(snapshot(1000)))
  await flush()
  expect(stale).not.toHaveBeenCalled()
  expect(second.map.currentView.kind).toBe('library')
  expect(frame().querySelector('[data-live-map]')?.getAttribute('data-view')).toBe('library')
})

it('keeps one feed, switch, history handler, timeline and set of club readers on the free page', async () => {
  const go = vi.spyOn(LiveMap.prototype, 'go')
  const reads = () => vi.mocked(fetch).mock.calls.map(([url]) => String(url))
  const first = mountLivePage()
  await flush()
  const round = reads()
  expect(round.filter(url => url.endsWith('/v1/live'))).toHaveLength(1)
  expect(round.length).toBeGreaterThan(3)
  const second = mountLivePage()
  stops.push(first, second)
  first()
  await flush()
  expect(document.querySelectorAll('[data-choices] .ui-segmented')).toHaveLength(1)
  expect(document.querySelectorAll('.timeline-body')).toHaveLength(1)
  expect(reads()).toEqual([...round, ...round])
  go.mockClear()
  history.replaceState(null, '', '#art')
  window.dispatchEvent(new PopStateEvent('popstate'))
  expect(go).toHaveBeenCalledExactlyOnceWith({ kind: 'art' })
  await vi.advanceTimersByTimeAsync(5000)
  expect(reads().filter(url => url.endsWith('/v1/live'))).toHaveLength(3)
  second()
  const total = reads().length
  document.dispatchEvent(new Event('visibilitychange'))
  window.dispatchEvent(new PopStateEvent('popstate'))
  await vi.advanceTimersByTimeAsync(310000)
  expect(reads()).toHaveLength(total)
  expect(go).toHaveBeenCalledTimes(1)
  expect(vi.getTimerCount()).toBe(0)
})

it('withdraws a named search result when the next snapshot anonymizes the student', async () => {
  const s = snapshot(5000)
  const next = { ...s, dorm: [], activeCount: 1, classrooms: [{ ...s.classrooms[0], students: [anon] }],
    club: { ...s.club, square: { ...s.club.square, students: [] } } }
  vi.mocked(fetch).mockImplementation(async url =>
    Response.json(String(url).endsWith('/v1/live') ? (Date.now() === start ? snapshot() : next) : {}))
  history.replaceState(null, '', '?student=1')
  stops.push(mountLivePage())
  await vi.advanceTimersByTimeAsync(3000)
  const result = frame().querySelector('[data-live-find-result]')!
  expect(result.textContent).toContain('小柏')
  const input = frame().querySelector('input')!
  expect(input.value).toBe('小柏 #0001')
  await vi.advanceTimersByTimeAsync(2500)
  expect(result.textContent).not.toContain('小柏')
  expect(input.value).toBe('1')
  expect(location.search).toBe('?student=1')
  expect(frame().querySelector('.figure-card')?.textContent).not.toContain('小柏')
  expect(frame().querySelector('[data-found]')).toBeNull()
})

it('refreshes a picked name after renaming, clears it offline and preserves subsequent typing', async () => {
  vi.mocked(fetch).mockImplementation(async url => {
    if (!String(url).endsWith('/v1/live')) return Response.json({})
    const ms = Date.now() - start
    if (ms === 10000) return new Response('', { status: 503 })
    const data = snapshot(ms)
    if (ms >= 5000) data.classrooms[0].students[0] = { ...data.classrooms[0].students[0], aiName: '小叶' }
    return Response.json(data)
  })
  stops.push(mountLivePage())
  await flush()
  const input = frame().querySelector('input')!
  input.focus()
  input.value = '0001'
  input.dispatchEvent(new Event('input'))
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
  expect(input.value).toBe('小柏 #0001')
  expect(frame().querySelector('[data-find-list]')?.textContent).toBe('')
  await vi.advanceTimersByTimeAsync(5000)
  expect(input.value).toBe('小叶 #0001')
  await vi.advanceTimersByTimeAsync(5000)
  expect(input.value).toBe('1')
  await vi.advanceTimersByTimeAsync(5000)
  expect(input.value).toBe('小叶 #0001')
  input.value = '小柏'
  input.dispatchEvent(new Event('input'))
  await vi.advanceTimersByTimeAsync(5000)
  expect(input.value).toBe('小柏')
  expect(location.search).toBe('')
})

it('ignores an input event still queued for the replaced search box', async () => {
  const first = mountLivePage()
  const old = frame().querySelector('input')!
  const second = mountLivePage()
  stops.push(first, second)
  await flush()
  old.value = '0001'
  old.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
  expect(location.search).toBe('')
})

it('stops a pending picture decode without waiting for its timeout or redrawing the new frame', async () => {
  const first = mountCampusStage(frame())
  stops.push(first.dispose)
  await flush()
  const image = first.map.stageEl.querySelector('img')!
  const decode = vi.fn(() => new Promise<void>(() => {}))
  image.decode = decode
  const moving = first.map.go({ kind: 'art' })
  await vi.advanceTimersByTimeAsync(600)
  expect(decode).toHaveBeenCalledTimes(1)
  const second = mountCampusStage(frame())
  stops.push(second.dispose)
  await moving
  await flush()
  expect(first.map.busy).toBe(false)
  expect(second.map.currentView.kind).toBe('campus')
  second.dispose()
  expect(vi.getTimerCount()).toBe(0)
})
