// The message walls page in the browser: a switch over the four walls, and the chosen wall's latest notes under it,
// newest first. The wall chosen is kept in the address (?wall=junior), so a link can point at one.
import { site } from '../../config/site'
import { notice } from '../ui/notice'
import { schoolDateTime } from '../school/time'
import { enhanceSegmented } from '../ui/segmented'
import { linesNode, rowNode, skeleton, stackNode, whileLoading, wordNode, type SkeletonNode } from '../ui/skeleton'
import { readWall, WALLS, type WallId, type WallNote, type WallPage } from './wall'

const sources = () => ({ api: site.api, timeoutMs: site.statusTimeoutMs, fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, init) })

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

/** While a wall is read: a few notes, each who and when over what it says (WallBoard.astro shows it first). */
export function wallShapes(): SkeletonNode[] {
  return [70, 45, 85, 55].map((w) => stackNode(rowNode(wordNode(6), wordNode(5)), linesNode(1, { widths: [w] })))
}

/** What its placeholder says is read, here and in the live page's bubbles. */
export const WALL_WHAT = '留言墙'

const wallOf = (s: string | null): WallId => WALLS.find((w) => w.id === s)?.id ?? 'school'

/** One note: who wrote it and when, what it answers, and what it says. */
export function noteItem(note: WallNote, now: Date): HTMLLIElement {
  const li = el('li', 'note')
  // Which note it is, so the live page's bubbles can drop one taken down (wall-feed.ts).
  li.dataset.note = String(note.id)
  const head = el('p', 'note-head')
  head.append(el('span', 'who', note.student.displayName))
  const at = el('time', 'when', schoolDateTime(new Date(note.createdAt), now))
  at.dateTime = note.createdAt
  head.append(at)
  li.append(head)
  if (note.replyTo) {
    const quote = el('p', note.replyTo.gone ? 'reply gone' : 'reply')
    if (note.replyTo.gone || !note.replyTo.student) quote.textContent = '回复：原留言已经不在了'
    else {
      quote.append('回复 ', el('span', 'who', note.replyTo.student.displayName), `：${note.replyTo.excerpt}`)
    }
    li.append(quote)
  }
  li.append(el('p', 'text', note.text))
  return li
}

/** A wall's notes, or the sentence that stands in for them. */
export function wallBody(page: WallPage | 'closed' | 'unreachable', now: Date): HTMLElement {
  if (page === 'closed') return notice('留言墙还没有开放，开放以后这里会显示学生的留言。', { tone: 'closed' })
  if (page === 'unreachable') return notice('暂时读不到留言墙，过一会儿再来看看。', { tone: 'error' })
  if (!page.notes.length) return notice(`${page.wall.name}的留言墙上还没有留言。`, { tone: 'empty' })
  const list = el('ol', 'notes')
  list.setAttribute('aria-label', `${page.wall.name}留言墙的留言，新的在前`)
  for (const note of page.notes) list.append(noteItem(note, now))
  return list
}

export function mountWallPage(): void {
  const root = document.querySelector<HTMLElement>('[data-wall-page]')
  if (!root) return
  const body = root.querySelector<HTMLElement>('[data-body]')!
  const walls = enhanceSegmented(root.querySelector<HTMLElement>('[data-walls]')!, { onChange: (id) => void show(wallOf(id), true) })
  let asked = 0
  let pending: AbortController | null = null

  async function show(id: WallId, push: boolean) {
    walls.select(id, { silent: true, animate: false })
    if (push) {
      const url = new URL(location.href)
      if (id === 'school') url.searchParams.delete('wall')
      else url.searchParams.set('wall', id)
      history.replaceState(null, '', url)
    }
    const mine = ++asked
    // The first read has the page's placeholder; another wall puts it back if the answer is slow.
    pending?.abort()
    const ctrl = (pending = new AbortController())
    const read = readWall(sources(), id)
    const page = mine === 1 ? await read : await whileLoading(read, { show: () => body.replaceChildren(skeleton(wallShapes(), { what: WALL_WHAT })), signal: ctrl.signal })
    // A wall chosen meanwhile wins.
    if (mine !== asked) return
    body.replaceChildren(wallBody(page, new Date()))
  }

  void show(wallOf(new URL(location.href).searchParams.get('wall')), false)
}
