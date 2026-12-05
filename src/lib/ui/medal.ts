/*
 * A medal: the place of one of the first three (1, 2, 3) in a round disc (`ui-medal`): gold on straw, silver on a grey,
 * bronze on a persimmon tint. Styles: components/ui/medal.css. The same HTML comes from components/ui/Medal.astro and
 * from `medal()` below. Its size is --ui-medal-size (1.625rem unless the page sets another).
 */

const ROOT = 'ui-medal'

/** The class and data attributes of a medal; Medal.astro spreads the same. */
export function medalAttrs(place: number, p: { className?: string } = {}): Record<string, string> {
  return { class: [ROOT, p.className ?? ''].filter(Boolean).join(' '), 'data-place': String(place) }
}

/** A medal with the place in it. */
export function medal(place: number, p: { className?: string } = {}, doc: Document = document): HTMLSpanElement {
  const el = doc.createElement('span')
  for (const [k, v] of Object.entries(medalAttrs(place, p))) el.setAttribute(k, v)
  el.textContent = String(place)
  return el
}
