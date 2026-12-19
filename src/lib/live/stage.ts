import { site } from '../../config/site'
import { watchCampus } from './feed'
import type { Scene } from './live'
import { LiveMap } from './map'
import { parseHash, type View } from './rooms'

const PAGE_EVERY_MS = 5000
const mounted = new WeakMap<HTMLElement, () => void>()

interface StageOptions {
  initial?: View
  /** Only reader actions come here. Programmatic shots use map.go directly. */
  navigate?: (href: string) => void
  /** The same snapshot handed to the map, not an acknowledgement that a move has finished. */
  onScene?: (scene: Scene) => void
}

/** Owns one CampusStage frame, its camera and one feed for the lifetime of the page. */
export function mountCampusStage(frame: HTMLElement, options: StageOptions = {}) {
  mounted.get(frame)?.()
  const controller = new AbortController()
  const { signal } = controller
  // Keep just the initial controls and picture. No generated seats, open cards or search data survive a remount.
  const initial = frame.cloneNode(true) as HTMLElement
  const map = new LiveMap(frame.querySelector<HTMLElement>('[data-live-map]')!, signal)
  const navigate = options.navigate ?? (href => void map.go(parseHash(href)))
  map.navigate = navigate
  if (options.initial) void map.go(options.initial)
  frame.addEventListener('click', e => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#"]')
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    navigate(a.getAttribute('href') ?? '#')
  }, { signal })

  const stop = watchCampus({
    api: site.api, timeoutMs: site.statusTimeoutMs,
    fetch: (input, init) => fetch(input, init),
  }, PAGE_EVERY_MS, scene => {
    map.render(scene)
    options.onScene?.(scene)
  })

  function dispose() {
    if (signal.aborted) return
    mounted.delete(frame)
    stop()
    controller.abort()
    frame.replaceChildren(...initial.childNodes)
  }
  mounted.set(frame, dispose)
  return { map, signal, dispose }
}
