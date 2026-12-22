/*
 * How many people take part in something, beside a picture of the place (`ui-participant-legend`). A headcount, not a
 * guest list: every figure is the same plain icon, so nobody can be told apart, and none is placed in the picture.
 * Styles: components/ui/participant-legend.css.
 */
import { el } from '../replays/people'

/** The figure, from Lucide (@lucide/astro's user-round): tests check it is the same. */
export const PERSON_ICON: [tag: string, attrs: Record<string, string>][] = [
  ['circle', { cx: '12', cy: '8', r: '5' }],
  ['path', { d: 'M20 21a8 8 0 0 0-16 0' }],
]
/** More people than this are written as "+N". */
export const MOST_FIGURES = 10

const NS = 'http://www.w3.org/2000/svg'
function person() {
  const svg = document.createElementNS(NS, 'svg')
  const attrs = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    class: 'lucide lucide-user-round',
  }
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v)
  for (const [tag, a] of PERSON_ICON) {
    const child = document.createElementNS(NS, tag)
    for (const [k, v] of Object.entries(a)) child.setAttribute(k, v)
    svg.append(child)
  }
  return svg
}

export function participantLegend(place: string, activity: string, count: number): HTMLElement {
  const panel = el('section', 'ui-participant-legend')
  panel.setAttribute('aria-label', '活动图例')
  const figures = el('div', 'ui-participant-legend__figures')
  figures.setAttribute('aria-hidden', 'true')
  figures.append(...Array.from({ length: Math.min(count, MOST_FIGURES) }, person))
  if (count > MOST_FIGURES) figures.append(el('span', undefined, `+${count - MOST_FIGURES}`))
  panel.append(
    el('strong', undefined, `${place} · ${activity}`),
    el('b', undefined, `${count} 位同学参加`),
    figures,
    el('small', undefined, '人物为示意排列'),
  )
  return panel
}
