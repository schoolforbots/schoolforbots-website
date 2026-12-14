/*
 * A row of a list that is one link as a whole (`ui-row-link`): a match in the football club's list, a class or a game
 * in a parent's replays. Styles: components/ui/row-link.css. The same HTML comes from components/ui/RowLink.astro and
 * from `rowLink()` below.
 *
 * The row is a block of its own: a hairline edge on the surface, the control's corners, apart from the next row. A
 * small round mark at its end (`ui-row-link__mark`, a play icon for a replay) says it can be opened, so no word such
 * as 看回放 is needed beside it; what the row is for goes in its name for screen readers (`label`), the parts in it
 * being laid out for the eye. Under the pointer the ground turns old paper and the mark fills; pressed, the ground is
 * deeper; with the keyboard's focus, the focus ring (not the pointer's look). Nothing changes size between them. How
 * the parts inside are laid out is the page's.
 *
 * `mark: 'expand'` (a chevron) is for a row that opens more under itself in the page rather than going somewhere: the
 * row's address keeps it open on a refresh, the page sets `aria-expanded` and `aria-controls` on it, and the chevron
 * turns over while it is open (a student on the doudizhu club's leaderboard, opening their week's games).
 */

import { REPLAY_ICONS } from './replay'

export const ROW_LINK = 'ui-row-link'
export const ROW_LINK_MARK = 'ui-row-link__mark'
/** A row among the links that does not open: the same block and edge, no mark, nothing under the pointer. */
export const ROW_STATIC = 'ui-row-static'
export const ROW_LINK_BLANK = 'ui-row-link__blank'

/** The mark at the end of the row: what opening it does (a replay; more under the row). */
export type RowLinkMark = 'play' | 'expand'

export interface RowLinkLook {
  href: string
  /** The row's name for screen readers: what opening it shows ("看回放：A 对 B，3 比 2"). */
  label: string
  mark?: RowLinkMark
  /** More classes, for its place in the page. */
  className?: string
}

/** The row's attributes; RowLink.astro spreads the same. */
export function rowLinkAttrs(p: RowLinkLook): Record<string, string> {
  return { class: [ROW_LINK, p.className ?? ''].filter(Boolean).join(' '), href: p.href, 'aria-label': p.label }
}

/** The size of the mark's icon, here and in RowLink.astro. */
export const ROW_LINK_ICON_SIZE = 14

const SVG_NS = 'http://www.w3.org/2000/svg'
// chevron-down, as @lucide/astro draws it.
const MARK_ICONS: Record<RowLinkMark, (typeof REPLAY_ICONS)['play']> = { play: REPLAY_ICONS.play, expand: [['path', { d: 'm6 9 6 6 6-6' }]] }
const MARK_ICON_NAMES: Record<RowLinkMark, string> = { play: 'play', expand: 'chevron-down' }

/** The mark: a small round with the icon as @lucide/astro draws it, hidden from screen readers. */
export function rowLinkMark(mark: RowLinkMark = 'play', doc: Document = document): HTMLElement {
  const box = doc.createElement('span')
  box.className = ROW_LINK_MARK
  box.setAttribute('aria-hidden', 'true')
  const svg = doc.createElementNS(SVG_NS, 'svg')
  const attrs: Record<string, string> = {
    xmlns: SVG_NS,
    width: String(ROW_LINK_ICON_SIZE),
    height: String(ROW_LINK_ICON_SIZE),
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    class: `lucide lucide-${MARK_ICON_NAMES[mark]}`,
    'aria-hidden': 'true',
  }
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v)
  for (const [tag, a] of MARK_ICONS[mark]) {
    const child = doc.createElementNS(SVG_NS, tag)
    for (const [k, v] of Object.entries(a)) child.setAttribute(k, v)
    svg.append(child)
  }
  box.append(svg)
  return box
}

/** The row: a link with the parts given, then the mark at its end. */
export function rowLink(p: RowLinkLook, children: (Node | string)[] = [], doc: Document = document): HTMLAnchorElement {
  const a = doc.createElement('a')
  for (const [k, v] of Object.entries(rowLinkAttrs(p))) a.setAttribute(k, v)
  a.append(...children, rowLinkMark(p.mark ?? 'play', doc))
  return a
}

/**
 * A row among the links that does not open (one anonymous on the doudizhu club's leaderboard): the same block, edge
 * and ground, with the mark's place left empty so its parts line up with the links' and it is as tall.
 */
export function rowStatic(className: string | undefined, children: (Node | string)[] = [], doc: Document = document): HTMLDivElement {
  const row = doc.createElement('div')
  row.className = [ROW_STATIC, className ?? ''].filter(Boolean).join(' ')
  const blank = doc.createElement('span')
  blank.className = ROW_LINK_BLANK
  blank.setAttribute('aria-hidden', 'true')
  row.append(...children, blank)
  return row
}
