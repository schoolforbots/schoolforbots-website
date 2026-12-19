// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { measureShot } from '../../../src/lib/live/framing'
import { mountWatch } from '../../../src/lib/live/watch'
import { snapshot, start } from './snapshot-fixture'

const el = (name: string) => document.querySelector<HTMLElement>(`[data-${name}]`)!
const line = () => el('tour-caption').textContent
const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms)
let dispose: (() => void) | undefined

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(start)
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(snapshot(Date.now() - start))))
  vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true)
  vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(1200)
  vi.spyOn(HTMLImageElement.prototype, 'decode').mockResolvedValue()
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return this.matches('.figure') ? new DOMRect(80, 60, 24, 24) :
      this.matches('.map-scroll, [data-live-map]') ? new DOMRect(0, 0, 300, 200) : new DOMRect()
  })
  document.body.innerHTML = `<main data-watch>
    <span data-tour-status></span><p data-tour-caption></p>
    <button data-tour-toggle></button><button data-tour-next></button>
    <a data-tour-explore></a><a data-tour-enroll hidden></a><a data-tour-library hidden></a>
    <div data-live-frame><div class="map-scroll"><div data-live-map><div data-live-camera>
      <div data-live-stage><img class="scene"/><div data-live-labels></div><div data-live-figures></div></div>
    </div></div></div></div>
  </main>`
})

afterEach(() => {
  dispose?.()
  dispose = undefined
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('counts the roles in the actual crop and refuses a folded, obscured or missing spectator', () => {
  const frame = el('live-frame')
  const figures = el('live-figures')
  const view = { kind: 'table', tableId: 'x' } as const
  for (const role of ['seated', 'seated', 'seated', 'watching', 'watching']) {
    const student = document.createElement('button')
    student.className = 'figure'
    student.dataset.kind = role === 'watching' ? 'anonymous' : 'student'
    student.dataset.role = role
    student.append(document.createElement('img'))
    figures.append(student)
  }
  expect(measureShot(frame, view)).toEqual({ visibility: 'clear', visibleSeats: 3, visibleSpectators: 2 })
  const last = figures.lastElementChild as HTMLElement
  last.getBoundingClientRect = () => new DOMRect(290, 50, 24, 24)
  expect(measureShot(frame, view)).toMatchObject({ visibility: 'limited', visibleSpectators: 1 })
  last.getBoundingClientRect = () => new DOMRect(210, 50, 24, 24)
  const title = document.createElement('p')
  title.className = 'room-title'
  title.getBoundingClientRect = last.getBoundingClientRect
  frame.append(title)
  expect(measureShot(frame, view)).toMatchObject({ visibility: 'limited', visibleSpectators: 1 })
  title.remove()
  last.className = 'more'
  expect(measureShot(frame, view)).toMatchObject({ visibility: 'limited', visibleSpectators: 1 })
  last.dataset.leaving = ''
  expect(measureShot(frame, view).visibility).toBe('not-ready')
})

it('speaks only after presentation, keeps one feed and never pushes a guided view to history', async () => {
  const push = vi.spyOn(history, 'pushState')
  dispose = mountWatch(el('watch'))
  await advance(50)
  expect(line()).not.toContain('答疑')
  await advance(2000)
  expect(line()).toContain('答疑')
  expect(el('tour-explore').getAttribute('href')).toContain('#primary')
  const caption = el('tour-caption').firstChild
  await advance(3000)
  expect(el('tour-caption').firstChild).toBe(caption)
  el('tour-next').click()
  expect(line()).not.toContain('答疑')
  await advance(2100)
  expect(line()).toContain('广场')
  expect(push).not.toHaveBeenCalled()
  expect(fetch).toHaveBeenCalledTimes(2)
  dispose()
  await advance(70000)
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(line()).toBe('')
  expect(vi.getTimerCount()).toBe(0)
})

it('lets a gesture cancel a move and requires explicit resume after hiding', async () => {
  dispose = mountWatch(el('watch'))
  await advance(100)
  el('live-frame').dispatchEvent(new Event('pointerdown'))
  await advance(18000)
  expect(el('watch').dataset.mode).toBe('manual')
  expect(el('live-map').dataset.view).toBe('campus')
  expect(fetch).toHaveBeenCalledTimes(4)
  el('tour-toggle').click()
  await advance(2000)
  expect(line()).toContain('答疑')
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  document.dispatchEvent(new Event('visibilitychange'))
  hidden.mockReturnValue(false)
  document.dispatchEvent(new Event('visibilitychange'))
  await advance(5000)
  expect(el('watch').dataset.mode).toBe('manual')
  expect(line()).toContain('暂停')
})

it('does not narrate a failed decode and withdraws the caption when the source fails', async () => {
  vi.mocked(HTMLImageElement.prototype.decode).mockRejectedValue(new Error('broken picture'))
  dispose = mountWatch(el('watch'))
  await advance(4000)
  expect(line()).not.toContain('答疑')
  vi.mocked(HTMLImageElement.prototype.decode).mockResolvedValue()
  await advance(1500)
  expect(line()).toContain('答疑')
  vi.mocked(fetch).mockResolvedValueOnce(Response.json(null))
  await advance(4500)
  expect(line()).toContain('暂时连不上')
  expect(el('watch').dataset.mode).toBe('following')
})
