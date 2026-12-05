/*
 * The way back from something opened in a page to the list it came from ("回到回放列表", "回到画廊", "回到目录",
 * "回到比赛列表"): a small quiet button with a left arrow, a link to the list. A button, not a text link: it is the one
 * way out of what is open, so it looks like a control. The same HTML comes from components/ui/BackButton.astro (for
 * pages made when the site is built) and from `backButton()` below (for parts made in the browser); both are the
 * shared button (lib/ui/button.ts) in the look below.
 */
import { button, type ButtonLook } from './button'

/** The look of every way back. */
export const BACK_LOOK = { variant: 'quiet', size: 'sm' } as const satisfies ButtonLook

/** The arrow's size in px, here and in BackButton.astro (the size a small button's icons have). */
export const BACK_ICON_SIZE = 14

/** The arrow, from Lucide (@lucide/astro's arrow-left, the site's one icon set): tests check it is the same. */
export const BACK_ICON: [tag: string, attrs: Record<string, string>][] = [
  ['path', { d: 'm12 19-7-7 7-7' }],
  ['path', { d: 'M19 12H5' }],
]

export interface BackButtonProps {
  /** The list to go back to. */
  href: string
  /** Where it goes, starting 回到 ("回到画廊"). */
  label: string
  /** More classes, for its place in the page. */
  className?: string
}

const SVG_NS = 'http://www.w3.org/2000/svg'

/** The arrow as @lucide/astro draws it, hidden from screen readers. */
function arrow(doc: Document): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, 'svg')
  const attrs: Record<string, string> = {
    xmlns: SVG_NS,
    width: String(BACK_ICON_SIZE),
    height: String(BACK_ICON_SIZE),
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    class: 'lucide lucide-arrow-left',
    'aria-hidden': 'true',
  }
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v)
  for (const [tag, a] of BACK_ICON) {
    const child = doc.createElementNS(SVG_NS, tag)
    for (const [k, v] of Object.entries(a)) child.setAttribute(k, v)
    svg.append(child)
  }
  return svg
}

/** Builds the way back, the same HTML as BackButton.astro. */
export function backButton(p: BackButtonProps, doc: Document = document): HTMLAnchorElement {
  return button({ ...BACK_LOOK, href: p.href, label: p.label, className: p.className, icon: arrow(doc) }, doc) as HTMLAnchorElement
}
