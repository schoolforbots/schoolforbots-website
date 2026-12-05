/*
 * A chat bubble (`ui-bubble`): who said it, round face on the left, and what they said in a bubble on the right whose
 * corner and small tail point at the face. Over the bubble, a line with the name (and whatever goes with it, a number
 * badge say) and the rest (the time); in the bubble, the words, after a quote of what they answer when they answer
 * something. Styles: components/ui/bubble.css. The same HTML comes from components/ui/Bubble.astro and from
 * `bubble()` below:
 *
 *   <li class="ui-bubble">
 *     <span class="ui-bubble__face" aria-hidden="true">(the face)</span>
 *     <div class="ui-bubble__main">
 *       <p class="ui-bubble__head"><span class="ui-bubble__who">(the name)</span>(the time)</p>
 *       <div class="ui-bubble__body"><p class="ui-bubble__quote">(what it answers)</p><p class="ui-bubble__text">(the words)</p></div>
 *     </div>
 *   </li>
 *
 * `continued`: the same one speaking again right after; the face keeps its room but is not drawn, the name is only for
 * screen readers, the bubble has no tail and sits closer to the one before. A list whose bubbles change sets it again
 * with `markRuns()`.
 *
 * `point`: words said in a picture, the bubble placed beside the one saying them, who is drawn there (an avatar in a
 * replay): no face, no line over the bubble unless a name is given, a smaller bubble with its tail on that side
 * (`left`, `right`: at the foot of the side, `up`: in the middle of the top) pointing at them (`data-point`). The page
 * places it.
 *
 * While the bubbles are read: a skeleton (lib/ui/skeleton.ts) with the class BUBBLE_WAIT and the shapes of
 * `waitingBubbles()`, each a face beside a name over a bubble.
 */

import { circleNode, rowNode, stackNode, wordNode, type SkeletonNode } from './skeleton'

export interface BubbleLook {
  /** The same one as the bubble before speaks again. */
  continued?: boolean
  /** Said in a picture, by one drawn on this side of the bubble: the tail points there, no face. */
  point?: BubblePoint
  /** More classes, for its place in the page. */
  className?: string
}

/** Where the one saying a bubble in a picture is, from the bubble. */
export type BubblePoint = 'left' | 'right' | 'up'

const ROOT = 'ui-bubble'

/** The class and data attributes of a bubble; Bubble.astro spreads the same. */
export function bubbleAttrs(p: BubbleLook = {}): Record<string, string> {
  const a: Record<string, string> = { class: [ROOT, p.className ?? ''].filter(Boolean).join(' ') }
  if (p.continued) a['data-continued'] = ''
  if (p.point) a['data-point'] = p.point
  return a
}

type Content = string | Node

export interface BubbleProps extends BubbleLook {
  /** The bubble's own element: an `li` in a list of them (the default), or a `div` / `article`. */
  as?: 'li' | 'div' | 'article'
  /** The round face, drawn by the page (a student's avatar); hidden from screen readers, the name says who. */
  face?: Node
  /** The name, first on the line over the bubble, and what goes with it (left out only for a bubble that points). */
  who?: Content | Content[]
  /** The rest of that line, after the name: the time. */
  meta?: Content[]
  /** What the words answer, quoted at the top of the bubble. */
  quote?: Content | Content[]
  /** The words. */
  text: Content
}

function part<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, className: string, content?: Content | Content[]): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag)
  node.className = className
  if (content !== undefined) node.append(...(Array.isArray(content) ? content : [content]))
  return node
}

/** A bubble with these parts, the same HTML as Bubble.astro. Text is set as text, never as markup. */
export function bubble(p: BubbleProps, doc: Document = document): HTMLElement {
  const root = doc.createElement(p.as ?? 'li')
  for (const [k, v] of Object.entries(bubbleAttrs(p))) root.setAttribute(k, v)
  const main = part(doc, 'div', 'ui-bubble__main')
  // A bubble that points has no face (the one saying it is drawn beside it), and a line over it only with a name.
  if (!p.point || p.who !== undefined) {
    const head = part(doc, 'p', 'ui-bubble__head', part(doc, 'span', 'ui-bubble__who', p.who ?? ''))
    if (p.meta) head.append(...p.meta)
    main.append(head)
  }
  const body = part(doc, 'div', 'ui-bubble__body')
  if (p.quote !== undefined) body.append(part(doc, 'p', 'ui-bubble__quote', p.quote))
  body.append(part(doc, 'p', 'ui-bubble__text', p.text))
  main.append(body)
  if (!p.point) {
    const face = part(doc, 'span', 'ui-bubble__face', p.face)
    face.setAttribute('aria-hidden', 'true')
    root.append(face)
  }
  root.append(main)
  return root
}

/** Marks a bubble as the same one speaking again (or not). */
export function setBubbleContinued(el: Element, continued: boolean): void {
  el.toggleAttribute('data-continued', continued)
}

/**
 * Marks each bubble in `list` that follows one by the same speaker, by `speaker(el)`: a key, or null for one who
 * cannot be told apart from others (an anonymous student), never run together. Run again after the list changes.
 */
export function markRuns(list: Element, speaker: (el: HTMLElement) => string | null): void {
  let before: string | null = null
  for (const el of list.children) {
    if (!el.classList.contains(ROOT)) {
      before = null
      continue
    }
    const who = speaker(el as HTMLElement)
    setBubbleContinued(el, who !== null && who === before)
    before = who
  }
}

/** The class of a skeleton whose shapes are `waitingBubbles()`: it draws them as bubbles. */
export const BUBBLE_WAIT = 'ui-bubble-wait'

/**
 * Placeholder bubbles: each a face `face` rem across beside a name over a bubble of a line or two. `rows` gives each
 * one's name and lines, in em.
 */
export function waitingBubbles(face = 2, rows: number[][] = [[7, 16], [8, 9], [6, 16, 11], [9, 14]]): SkeletonNode[] {
  return rows.map(([who = 6, ...lines]) => rowNode(circleNode(face), stackNode(wordNode(who), stackNode(...lines.map((w) => wordNode(w))))))
}
