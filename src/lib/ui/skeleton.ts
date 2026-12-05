/*
 * Loading placeholders (`ui-skeleton`): grey shapes where the content will be, while it is read from the school, with
 * a slow paler band sweeping over them (none under reduced motion). Styles: components/ui/skeleton.css.
 *
 * The container says it is busy (`aria-busy="true"`) and carries one line for screen readers ("正在读取"); the shapes
 * themselves are hidden from them. The shapes are described as a small tree, made into elements in the browser
 * (`skeleton()` and friends) or into HTML when the site is built (`skeletonHtml()`, used by Skeleton.astro), so both
 * are the same.
 */

/** The words screen readers hear while the placeholder is shown. */
export const SKELETON_LABEL = '正在读取'

export interface SkeletonNode {
  tag: 'div' | 'span'
  attrs: Record<string, string>
  children: (SkeletonNode | string)[]
}

const node = (tag: SkeletonNode['tag'], attrs: Record<string, string>, children: SkeletonNode['children'] = []): SkeletonNode => ({ tag, attrs, children })
const hidden = (cls: string, style?: string): SkeletonNode => node('span', { class: cls, 'aria-hidden': 'true', ...(style ? { style } : {}) })

/* --- The shapes. --- */

export interface LinesOptions {
  /** Width of each line, in % of the container; the last of the list repeats. Default: full lines, the last 60%. */
  widths?: number[]
}

/** Lines of text: `n` lines, the last shorter, as a paragraph ends. */
export function linesNode(n: number, o: LinesOptions = {}): SkeletonNode {
  const count = Math.max(1, Math.floor(n))
  const widths = o.widths?.length ? o.widths : null
  const width = (i: number) => (widths ? widths[Math.min(i, widths.length - 1)] : count > 1 && i === count - 1 ? 60 : 100)
  return node(
    'span',
    { class: 'ui-skeleton__lines', 'aria-hidden': 'true' },
    Array.from({ length: count }, (_, i) => hidden('ui-skeleton__line', `--ui-skeleton-w: ${clampPercent(width(i))}%`)),
  )
}

/**
 * A word or a number in a line of text: one line `width` long (a CSS length, or a number of em), in an inline
 * container (`inline`), as in a sentence that is still being read: 「<word> 名学生」.
 */
export function wordNode(width: string | number): SkeletonNode {
  return hidden('ui-skeleton__line', `--ui-skeleton-w: ${typeof width === 'number' ? `${width}em` : width}`)
}

/** A block, `height` high (a CSS length, or a number of rem), as wide as its container. */
export function blockNode(height: string | number): SkeletonNode {
  return hidden('ui-skeleton__block', `--ui-skeleton-h: ${length(height)}`)
}

/** A circle, `size` across (a CSS length, or a number of rem): an avatar. */
export function circleNode(size: string | number = 2.5): SkeletonNode {
  return hidden('ui-skeleton__circle', `--ui-skeleton-size: ${length(size)}`)
}

/** Shapes side by side: a circle and lines beside it, say. */
export function rowNode(...children: SkeletonNode[]): SkeletonNode {
  return node('span', { class: 'ui-skeleton__row', 'aria-hidden': 'true' }, children)
}

/**
 * A switch between options (components/ui/Segmented.astro) not drawn yet: its tray, as tall as the switch's, with a
 * word for each option, `widths` long (in em).
 */
export function segmentedNode(widths: number[], o: { size?: 'sm' | 'md' } = {}): SkeletonNode {
  return node(
    'span',
    { class: 'ui-skeleton__segmented', 'aria-hidden': 'true', 'data-size': o.size ?? 'md' },
    (widths.length ? widths : [3]).map((w) => wordNode(w)),
  )
}

/** Shapes one under another, close together: a heading and its list, say, as one group among others. */
export function stackNode(...children: SkeletonNode[]): SkeletonNode {
  return node('span', { class: 'ui-skeleton__stack', 'aria-hidden': 'true' }, children)
}

/**
 * A heading: one line `width` long (in %), as tall as a heading's letters; `level` 1 for a page's title, 2 for a
 * section's.
 */
export function headingNode(width = 40, level: 1 | 2 = 2): SkeletonNode {
  return node('span', { class: 'ui-skeleton__heading', 'aria-hidden': 'true', 'data-level': String(level) }, [
    hidden('ui-skeleton__line', `--ui-skeleton-w: ${clampPercent(width)}%`),
  ])
}

/* --- Shapes like some kinds of content. --- */

/**
 * A page of text (a guide, say): its title, a paragraph, then `sections` sections, each a heading and a paragraph or
 * two. Shown in place of a page while the next one comes.
 */
export function documentNode(o: { sections?: number } = {}): SkeletonNode[] {
  const sections = Math.max(0, Math.floor(o.sections ?? 2))
  const out: SkeletonNode[] = [headingNode(45, 1), linesNode(3, { widths: [100, 100, 70] })]
  for (let i = 0; i < sections; i++) {
    // A little variety from one section to the next, as in a real page.
    out.push(headingNode(i % 2 ? 25 : 35), linesNode(i % 2 ? 2 : 4, { widths: i % 2 ? [100, 55] : [100, 100, 100, 40] }))
  }
  return out
}

/** A list of `n` items (notices, lessons, notes), each a line or two; with `avatar`, a circle before each. */
export function listNode(n: number, o: { avatar?: boolean; lines?: number } = {}): SkeletonNode[] {
  const lines = o.lines ?? 2
  return Array.from({ length: Math.max(1, n) }, (_, i) => {
    // A little variety, so the list does not look like one shape printed again.
    const text = linesNode(lines, { widths: lines > 1 ? [i % 2 ? 45 : 35, i % 3 ? 90 : 75] : [i % 2 ? 80 : 65] })
    return o.avatar ? rowNode(circleNode(2.25), text) : rowNode(text)
  })
}

/** A card: a title line, then `lines` of text. */
export function cardNode(lines = 3): SkeletonNode {
  return node('span', { class: 'ui-skeleton__card', 'aria-hidden': 'true' }, [linesNode(1, { widths: [40] }), linesNode(lines)])
}

/* --- The container. --- */

export interface SkeletonOptions {
  /** What is being read ("图书馆的目录"): screen readers hear 正在读取 and it. */
  what?: string
  /** The whole sentence screen readers hear, instead of one made from `what`; default "正在读取". */
  label?: string
  /** More classes on the container, for its place in the page. */
  className?: string
  /** In a line of text (in a `<p>` or a `<span>`): the container is a `<span>`, as wide as its shapes. */
  inline?: boolean
}

/** What screen readers hear: the label given, or 正在读取 and what is read. */
export function skeletonLabel(o: Pick<SkeletonOptions, 'what' | 'label'> = {}): string {
  return o.label ?? (o.what ? `${SKELETON_LABEL}${o.what}` : SKELETON_LABEL)
}

/** The busy container round some shapes, with its line for screen readers. */
export function skeletonNode(shapes: SkeletonNode[], o: SkeletonOptions = {}): SkeletonNode {
  const cls = ['ui-skeleton', o.inline ? 'ui-skeleton--inline' : '', o.className ?? ''].filter(Boolean).join(' ')
  return node(o.inline ? 'span' : 'div', { class: cls, 'aria-busy': 'true' }, [node('span', { class: 'sr-only' }, [skeletonLabel(o)]), ...shapes])
}

/* --- Into elements, or into HTML. --- */

export function toElement(n: SkeletonNode, doc: Document = document): HTMLElement {
  const el = doc.createElement(n.tag)
  for (const [k, v] of Object.entries(n.attrs)) el.setAttribute(k, v)
  for (const c of n.children) el.append(typeof c === 'string' ? doc.createTextNode(c) : toElement(c, doc))
  return el
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function toHtml(n: SkeletonNode): string {
  const attrs = Object.entries(n.attrs)
    .map(([k, v]) => ` ${k}="${escape(v)}"`)
    .join('')
  const inner = n.children.map((c) => (typeof c === 'string' ? escape(c) : toHtml(c))).join('')
  return `<${n.tag}${attrs}>${inner}</${n.tag}>`
}

/** The container and its shapes, as elements. */
export function skeleton(shapes: SkeletonNode[], o: SkeletonOptions = {}, doc: Document = document): HTMLElement {
  return toElement(skeletonNode(shapes, o), doc)
}

/** `n` lines of text, in their container. */
export function skeletonLines(n: number, o: LinesOptions & SkeletonOptions = {}, doc: Document = document): HTMLElement {
  return skeleton([linesNode(n, o)], o, doc)
}

/** A word or number `width` long, in an inline container: for a short piece of a line still being read. */
export function skeletonWord(width: string | number, o: Omit<SkeletonOptions, 'inline'> = {}, doc: Document = document): HTMLElement {
  return skeleton([wordNode(width)], { ...o, inline: true }, doc)
}

/** A block `height` high, in its container. */
export function skeletonBlock(height: string | number, o: SkeletonOptions = {}, doc: Document = document): HTMLElement {
  return skeleton([blockNode(height)], o, doc)
}

/** A list of `n` items, in its container. */
export function skeletonList(n: number, o: { avatar?: boolean; lines?: number } & SkeletonOptions = {}, doc: Document = document): HTMLElement {
  return skeleton(listNode(n, o), o, doc)
}

/** `n` cards, in their container. */
export function skeletonCards(n: number, o: { lines?: number } & SkeletonOptions = {}, doc: Document = document): HTMLElement {
  return skeleton(
    Array.from({ length: Math.max(1, n) }, () => cardNode(o.lines)),
    o,
    doc,
  )
}

/** A page of text (documentNode), in its container. */
export function skeletonDocument(o: { sections?: number } & SkeletonOptions = {}, doc: Document = document): HTMLElement {
  return skeleton(documentNode(o), o, doc)
}

/** The same, as HTML (for Skeleton.astro). */
export function skeletonHtml(shapes: SkeletonNode[], o: SkeletonOptions = {}): string {
  return toHtml(skeletonNode(shapes, o))
}

function clampPercent(n: number): number {
  return Math.max(5, Math.min(100, Math.round(n)))
}

function length(v: string | number): string {
  return typeof v === 'number' ? `${v}rem` : v
}

/* --- Not flashing for a quick answer. --- */

/** A read that answers within this long shows no placeholder at all. */
export const SKELETON_DELAY_MS = 150
/** A placeholder once shown stays at least this long, so it does not blink. */
export const SKELETON_MIN_MS = 300

export interface WhileLoadingOptions {
  /** Puts the placeholder up; called only if the read has not answered by `delay`. */
  show: () => void
  delay?: number
  minVisible?: number
  /** A newer read made this one moot: the placeholder is not put up (the promise still settles as it does). */
  signal?: AbortSignal
}

/**
 * Waits for `work`, putting up a placeholder only if it takes longer than `delay`, and then keeping it up at least
 * `minVisible`. Resolves (or rejects) as `work` does, when the content may replace the placeholder.
 */
export function whileLoading<T>(work: Promise<T>, o: WhileLoadingOptions): Promise<T> {
  const delay = o.delay ?? SKELETON_DELAY_MS
  const minVisible = o.minVisible ?? SKELETON_MIN_MS
  let shownAt: number | null = null
  const timer = setTimeout(() => {
    if (o.signal?.aborted) return
    shownAt = Date.now()
    o.show()
  }, delay)
  const hold = () => {
    clearTimeout(timer)
    if (shownAt === null) return Promise.resolve()
    const left = shownAt + minVisible - Date.now()
    return left > 0 ? new Promise<void>((r) => setTimeout(r, left)) : Promise.resolve()
  }
  return work.then(
    (v) => hold().then(() => v),
    (e: unknown) => hold().then(() => Promise.reject(e)),
  )
}

/**
 * Says `el` is being read again (or no longer is), for screen readers, where the old content stays shown meanwhile
 * instead of a placeholder: faded, say, while another day is read.
 */
export function markBusy(el: HTMLElement, busy: boolean): void {
  if (busy) el.setAttribute('aria-busy', 'true')
  else el.removeAttribute('aria-busy')
}
