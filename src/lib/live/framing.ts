import type { Stage } from './observer/director'
import type { View } from './view'

type Reading = Pick<Stage, 'visibility' | 'visibleSeats' | 'visibleSpectators'>
const pending: Reading = { visibility: 'not-ready' }

/** Measure the actual map after camera motion. Decoration (bobbing, gestures) is never evidence. */
export function measureShot(frame: HTMLElement, view: View): Reading {
  const scroll = frame.querySelector<HTMLElement>('.map-scroll')!
  const rect = scroll.getBoundingClientRect()
  const map = frame.querySelector<HTMLElement>('[data-live-map]')!.getBoundingClientRect()
  const left = Math.max(0, rect.left, map.left)
  const right = Math.min(window.innerWidth, rect.right, map.right)
  const top = Math.max(0, rect.top, map.top)
  const bottom = Math.min(window.innerHeight, rect.bottom, map.bottom)
  if (right <= left || bottom <= top) return pending

  const blockers = [...frame.querySelectorAll<HTMLElement>('.room-title, .figure-card, [data-live-detail], [data-live-list], [data-live-toast]')]
    .filter(el => !el.hidden).map(el => el.getBoundingClientRect()).filter(r => r.width && r.height)
  const figures = frame.querySelector<HTMLElement>('[data-live-figures]')!
  if (figures.querySelector('[data-entering], [data-leaving]')) return pending
  let limited = !!figures.querySelector('.more')
  let visibleSeats = 0
  let visibleSpectators = 0
  let students = 0
  for (const el of figures.querySelectorAll<HTMLElement>('.figure')) {
    if (el.dataset.kind !== 'student' && el.dataset.kind !== 'anonymous') continue
    if (view.kind === 'campus' && el.dataset.place !== 'playground') continue
    const img = el.querySelector('img')
    if (!img?.complete || !img.naturalWidth || el.getAnimations().some(a => a instanceof CSSTransition &&
        ['left', 'top', 'opacity'].includes(a.transitionProperty))) return pending
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height || r.left < left || r.right > right || r.top < top || r.bottom > bottom ||
        blockers.some(b => r.right > b.left && r.left < b.right && r.top < b.bottom && r.bottom > b.top)) {
      limited = true
      continue
    }
    students++
    if (el.dataset.role === 'seated') visibleSeats++
    if (el.dataset.role === 'watching') visibleSpectators++
  }
  return { visibility: students && !limited ? 'clear' : 'limited', visibleSeats, visibleSpectators }
}
