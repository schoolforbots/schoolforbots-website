import { vi } from 'vitest'
import { createObserver } from '../../../scripts/mock-observer.mjs'
import { mountObserver } from '../../../src/lib/observer/player'

type Answer = [status: number, body: unknown]
type Before = (route: string, at: string | null, answer: () => Answer) => Promise<Answer | Response | undefined> | undefined

/** /watch/ in a scenario, under fake timers, with the mock school behind `fetch`. */
export function watch(scenario: string, before?: Before, state?: object, touring?: (on: boolean) => void) {
  vi.useFakeTimers()
  vi.setSystemTime(Date.parse('2027-01-14T16:00:05Z'))
  vi.spyOn(HTMLImageElement.prototype, 'decode').mockResolvedValue()
  vi.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(1664)
  vi.spyOn(HTMLImageElement.prototype, 'naturalHeight', 'get').mockReturnValue(1040)
  const root = document.createElement('main')
  root.innerHTML = `<span data-kind hidden></span>
    <section data-screen tabindex="-1">
      <div data-campus hidden><div data-camera><i data-mark hidden></i><span data-spot hidden></span></div></div>
      <div data-room hidden></div><div data-art hidden></div><div data-skeleton hidden></div><p data-message hidden></p>
    </section>
    <span data-time></span><span data-date></span><strong data-tour-caption></strong><span data-narration></span>
    <button data-tour-toggle hidden></button><button data-exit hidden></button><button data-retry hidden></button>
    <a data-enter hidden></a><a data-tour-enroll hidden></a>
    <label data-progress hidden><input type="range" min="0" step="1"></label>`
  document.body.append(root)
  const observer = createObserver(scenario)
  Object.assign(observer.state, state)
  const requests: { route: string; at: string | null; url: URL; init: RequestInit; time: number }[] = []
  /** `deaf`: answers arrive even after the page has given up on them. */
  const hooks = { before, deaf: false }
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    const route = url.pathname.split('/').at(-1)!
    const at = url.searchParams.get('atMs')
    requests.push({ route, at, url, init, time: performance.now() })
    const access = new Headers(init.headers).get('X-Observer-Access') ?? undefined
    const answer = () => observer.answer(route, url.searchParams, access) as Answer
    const trip = observer.trip()
    const travel = () => new Promise<void>((go) => setTimeout(go, trip))
    const given = hooks.before?.(route, at, answer)
    const aborted = () =>
      new Promise<never>((_, reject) => {
        if (!hooks.deaf) init.signal!.addEventListener('abort', () => reject(Error('aborted')))
      })
    if (trip) await Promise.race([travel(), aborted()])
    const reply = (given && (await Promise.race([given, aborted()]))) ?? answer()
    if (trip) await Promise.race([travel(), aborted()])
    if (reply instanceof Response) return reply
    const [status, body] = reply
    return Response.json(body, { status })
  })
  const dispose = mountObserver(root, touring)
  const get = <T extends HTMLElement = HTMLElement>(name: string) => root.querySelector<T>(`[data-${name}]`)!
  const slider = root.querySelector('input')!
  const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms)
  const words = ['kind', 'spot', 'room', 'message', 'time', 'date', 'tour-caption', 'narration']
  const drawn = () => !!root.querySelector('[data-art]:not([hidden]) svg')
  /** Everything a viewer could read or a screen reader could say. */
  const seen = () =>
    words
      .map(get)
      .filter((node) => !node.closest('[hidden]') && node.textContent)
      .map((node) => node.textContent)
      .join(' | ')
  return {
    root, observer, requests, hooks, get, slider, advance, dispose, drawn, seen,
    seek(ms: number) {
      slider.value = String(ms)
      slider.dispatchEvent(new Event('input'))
    },
    async until(what: () => boolean, ms = 10_000) {
      for (let t = 0; t < ms && !what(); t += 50) await advance(50)
      if (!what()) throw Error('still: ' + seen())
    },
    frames: () => requests.filter((r) => r.route === 'frame').map((r) => r.at),
  }
}

export function cleanUp(page?: { dispose(): void }) {
  page?.dispose()
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
}
