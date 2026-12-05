/*
 * A search box (`ui-search`): its label, a field with a magnifier, the words typed and a button that clears them, and
 * under it a line that says what was found. Styles: components/ui/search.css. The same HTML comes from
 * components/ui/Search.astro (for pages made when the site is built) and from `search()` below (for parts made in the
 * browser); `enhanceSearch()` gives either one its behaviour.
 *
 * The label is seen (`<label for>`), so the box keeps its name once something is typed; where the place already says
 * what the box is for, it can be for screen readers only (`hideLabel`). The whole is a search landmark named by it.
 * Typing calls `onSearch` once the typing pauses (`delayMs`); Enter, the clear button and Esc call it at once.
 */
import { button } from './button'

export interface SearchProps {
  /** What is looked for ("找一节课"): the label of the box, and the landmark's name. */
  label: string
  /** The label for screen readers only, where the place already says what the box is for. */
  hideLabel?: boolean
  /** An example of what to type; not instead of the label. */
  placeholder?: string
  /** The words in the box at first. */
  value?: string
  /** At most this many characters. Default 40. */
  maxLength?: number
  /** The input's id; one is made up when left out. */
  id?: string
  /** More classes on the box, for its place in the page. */
  className?: string
}

export interface SearchOptions {
  /** Called with the words typed once typing pauses, and at once on Enter, Esc and the clear button. */
  onSearch?: (value: string) => void
  /** How long typing pauses before `onSearch` is called, in ms. Default 250; 0 calls it on every keystroke. */
  delayMs?: number
}

export interface SearchController {
  readonly root: HTMLElement
  readonly input: HTMLInputElement
  /** The words in the box. */
  readonly value: string
  /** Puts these words in the box; with `silent`, without calling `onSearch`. */
  set(value: string, o?: { silent?: boolean }): void
  /** The line under the box (what was found); hidden when empty. */
  say(text: string): void
  /** Stops listening and drops a call still waiting; the HTML stays. */
  destroy(): void
}

const ROOT = 'ui-search'
const LABEL = 'ui-search__label'
const FIELD = 'ui-search__field'
const INPUT = 'ui-search__input'
const CLEAR = 'ui-search__clear'
const RESULT = 'ui-search__result'
const HIT = 'ui-search__hit'

type Attrs = Record<string, string>
let made = 0

/** The ids of the input and the label; made up when not given. Search.astro uses the same. */
export function searchIds(id?: string): { input: string; label: string } {
  const input = id ?? `ui-search-${++made}`
  return { input, label: `${input}-label` }
}

/** The attributes of the box itself; Search.astro spreads the same. */
export function searchRootAttrs(p: Pick<SearchProps, 'className'>, ids: { label: string }): Attrs {
  return { class: [ROOT, p.className ?? ''].filter(Boolean).join(' '), role: 'search', 'aria-labelledby': ids.label }
}

/** The attributes of the label; Search.astro spreads the same. */
export function searchLabelAttrs(p: Pick<SearchProps, 'hideLabel'>, ids: { input: string; label: string }): Attrs {
  return { class: p.hideLabel ? `${LABEL} sr-only` : LABEL, id: ids.label, for: ids.input }
}

/** The attributes of the input; Search.astro spreads the same. */
export function searchInputAttrs(p: Pick<SearchProps, 'placeholder' | 'maxLength'>, ids: { input: string }): Attrs {
  const a: Attrs = { class: INPUT, id: ids.input, type: 'search', autocomplete: 'off', enterkeyhint: 'search', maxlength: String(p.maxLength ?? 40) }
  if (p.placeholder) a.placeholder = p.placeholder
  return a
}

/** The clear button: a small round icon button (Button.astro and `button()` alike), named 清除. */
export const SEARCH_CLEAR = { variant: 'ghost', size: 'sm', pill: true, iconOnly: true, className: CLEAR, label: '清除', iconSize: 15 } as const

/** @lucide/astro's search and x, drawn in the browser; tests/unit/ui/search.test.ts checks they are the same. */
export const SEARCH_ICONS: Record<'search' | 'x', [string, Record<string, string>][]> = {
  search: [
    ['path', { d: 'm21 21-4.34-4.34' }],
    ['circle', { cx: '11', cy: '11', r: '8' }],
  ],
  x: [
    ['path', { d: 'M18 6 6 18' }],
    ['path', { d: 'm6 6 12 12' }],
  ],
}

const SVG_NS = 'http://www.w3.org/2000/svg'

/** An icon as @lucide/astro draws it, hidden from screen readers. */
export function searchIcon(name: keyof typeof SEARCH_ICONS, size: number, doc: Document = document): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, 'svg')
  const attrs: Attrs = {
    xmlns: SVG_NS,
    width: String(size),
    height: String(size),
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    class: `lucide lucide-${name}`,
    'aria-hidden': 'true',
  }
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v)
  for (const [tag, a] of SEARCH_ICONS[name]) {
    const child = doc.createElementNS(SVG_NS, tag)
    for (const [k, v] of Object.entries(a)) child.setAttribute(k, v)
    svg.append(child)
  }
  return svg
}

function setAttrs(el: Element, attrs: Attrs): void {
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
}

/** Builds the box, the same HTML as Search.astro. Give it its behaviour with `enhanceSearch()`. */
export function search(p: SearchProps, doc: Document = document): HTMLElement {
  const ids = searchIds(p.id)
  const root = doc.createElement('div')
  setAttrs(root, searchRootAttrs(p, ids))
  const label = doc.createElement('label')
  setAttrs(label, searchLabelAttrs(p, ids))
  label.textContent = p.label
  const field = doc.createElement('div')
  field.className = FIELD
  const input = doc.createElement('input')
  setAttrs(input, searchInputAttrs(p, ids))
  input.value = p.value ?? ''
  const { label: name, iconSize, ...look } = SEARCH_CLEAR
  const clear = button({ ...look, ariaLabel: name, icon: searchIcon('x', iconSize, doc) }, doc)
  clear.hidden = !p.value
  field.append(searchIcon('search', 16, doc), input, clear)
  const result = doc.createElement('p')
  setAttrs(result, { class: RESULT, 'aria-live': 'polite' })
  result.hidden = true
  root.append(label, field, result)
  return root
}

/* --- Matching, apart from the page, so it can be tested on its own. --- */

/** The words looked for: what was typed, split at spaces, in lower case; none for nothing but spaces. */
export function searchTerms(raw: string): string[] {
  return [...new Set(raw.toLowerCase().split(/\s+/).filter(Boolean))]
}

/** Whether every word looked for is in one of these texts or another. */
export function matchesTerms(texts: string[], terms: string[]): boolean {
  const hay = texts.map((t) => t.toLowerCase())
  return terms.every((term) => hay.some((h) => h.includes(term)))
}

/** Where the words looked for are in `text`, as [start, end) ranges in order, overlapping ones joined. */
export function hitRanges(text: string, terms: string[]): [number, number][] {
  const low = text.toLowerCase()
  const ranges: [number, number][] = []
  for (const term of terms) {
    for (let at = low.indexOf(term); at !== -1; at = low.indexOf(term, at + 1)) ranges.push([at, at + term.length])
  }
  ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const out: [number, number][] = []
  for (const r of ranges) {
    const last = out[out.length - 1]
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1])
    else out.push([...r])
  }
  return out
}

/** `text` with the words looked for marked (`<mark class="ui-search__hit">`). */
export function highlight(text: string, terms: string[], doc: Document = document): DocumentFragment {
  const out = doc.createDocumentFragment()
  let at = 0
  for (const [start, end] of hitRanges(text, terms)) {
    if (start > at) out.append(text.slice(at, start))
    const mark = doc.createElement('mark')
    mark.className = HIT
    mark.textContent = text.slice(start, end)
    out.append(mark)
    at = end
  }
  if (at < text.length) out.append(text.slice(at))
  return out
}

/* --- Behaviour. --- */

/** Gives a box (from Search.astro or `search()`) its behaviour. */
export function enhanceSearch(root: HTMLElement, opts: SearchOptions = {}): SearchController {
  const input = root.querySelector<HTMLInputElement>(`.${INPUT}`)!
  const clear = root.querySelector<HTMLElement>(`.${CLEAR}`)
  const result = root.querySelector<HTMLElement>(`.${RESULT}`)
  const win = root.ownerDocument.defaultView
  const delay = opts.delayMs ?? 250
  let timer: ReturnType<typeof setTimeout> | undefined
  let told: string | null = null

  const tell = (value: string) => {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
    // The same words again (Enter after the pause, say) are not looked for twice.
    if (value === told) return
    told = value
    opts.onSearch?.(value)
  }
  const showClear = () => {
    if (clear) clear.hidden = !input.value
  }
  const onInput = () => {
    showClear()
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
    if (delay <= 0) return tell(input.value)
    timer = (win ?? globalThis).setTimeout(() => tell(input.value), delay)
  }
  const empty = () => {
    input.value = ''
    showClear()
    tell('')
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      tell(input.value)
    } else if (e.key === 'Escape' && input.value) {
      // Esc empties the box; with it already empty, Esc is left to the page.
      e.preventDefault()
      empty()
    }
  }
  const onClear = () => {
    empty()
    input.focus()
  }

  input.addEventListener('input', onInput)
  input.addEventListener('keydown', onKey)
  clear?.addEventListener('click', onClear)
  told = input.value
  showClear()

  return {
    root,
    input,
    get value() {
      return input.value
    },
    set(value, o = {}) {
      input.value = value
      showClear()
      if (o.silent) {
        if (timer !== undefined) clearTimeout(timer)
        timer = undefined
        told = value
      } else tell(value)
    },
    say(text) {
      if (!result) return
      result.textContent = text
      result.hidden = !text
    },
    destroy() {
      if (timer !== undefined) clearTimeout(timer)
      input.removeEventListener('input', onInput)
      input.removeEventListener('keydown', onKey)
      clear?.removeEventListener('click', onClear)
    },
  }
}
