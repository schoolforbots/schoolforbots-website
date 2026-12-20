import { site } from '../../config/site'
import { schoolDate } from '../school/time'
import { ART_EVERY_MS, dayConflict, readStory, recapEnd } from './art-story'

export interface StoryLink {
  href: string
  title: string
}

/** Reuse the campus feed's ticks. Only a quiet night needs an extra public read.
 * Keep just the destination and its label, and revalidate the original on arrival. */
export function storyLink(change: (link?: StoryLink) => void, signal?: AbortSignal) {
  let session: AbortController | undefined
  let timer: number | undefined
  let sample: number | null = null
  let next = 0
  const clear = () => {
    window.clearTimeout(timer)
    session?.abort()
    session = undefined
    change()
  }
  const suspend = () => {
    next = 0
    clear()
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) suspend() }, { signal })
  window.addEventListener('pagehide', suspend, { signal })
  signal?.addEventListener('abort', suspend, { once: true })

  return (quiet: boolean, at: string | null) => {
    const now = Date.now()
    sample = at ? Date.parse(at) : null
    if (import.meta.env.PUBLIC_CAMPUS_NEWS === 'off' || !quiet || signal?.aborted || document.hidden ||
        now >= recapEnd(now) || dayConflict(now, sample)) {
      if (session) clear()
      return
    }
    if (now < next) return
    if (session) clear()
    const active = session = new AbortController()
    next = Math.min(now + ART_EVERY_MS, recapEnd(now))
    timer = window.setTimeout(clear, next - now)
    const src = { api: site.api, timeoutMs: site.statusTimeoutMs, fetch: (url: RequestInfo | URL, init?: RequestInit) => fetch(url, init), signal: active.signal }
    void readStory(src, Date.now, () => sample).then(result => {
      if (active.signal.aborted || result === 'closed' || !result.story) return
      const end = Date.now()
      if (end < now || end >= next || dayConflict(end, sample)) return
      const { id, at, edition } = result.story
      const title = edition === 'recap' ? `${schoolDate(new Date(at), new Date(end))}校园回顾` : '今天值得看'
      change({ href: '/live/?story=' + id, title })
    })
  }
}
