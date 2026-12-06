// The message walls page in the browser: a switch over the four walls, and the chosen wall's latest notes under it as
// chat bubbles, newest first, twenty at a time. The wall chosen is kept in the address (?wall=junior), so a link can point at one.
import { site } from '../../config/site'
import { notice } from '../ui/notice'
import { schoolDateTime } from '../school/time'
import { enhanceSegmented } from '../ui/segmented'
import { skeleton, whileLoading, type SkeletonNode } from '../ui/skeleton'
import { studentName } from '../ui/student-name'
import { bubble, BUBBLE_WAIT, markRuns, waitingBubbles } from '../ui/bubble'
import { avatar } from '../replays/people'
import { readWall, WALL_LIMIT, WALLS, type WallId, type WallNote, type WallPage } from './wall'

const sources = () => ({ api: site.api, timeoutMs: site.statusTimeoutMs, fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, init) })

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

/** A few notes as bubbles while they are read: each a face beside a name over a bubble of a line or two. */
export function noteShapes(face: NoteFace): SkeletonNode[] {
  return waitingBubbles(face === 'lg' ? 2.5 : 2)
}

/** While a wall is read on the wall page (WallBoard.astro shows it first). */
export function wallShapes(): SkeletonNode[] {
  return noteShapes('lg')
}

/** What its placeholder says is read, here and in the live page's bubbles. */
export const WALL_WHAT = '留言墙'

const wallOf = (s: string | null): WallId => WALLS.find((w) => w.id === s)?.id ?? 'school'

/** How big a note's face is: the wall page's (lg) or the live page's smaller window's (md). */
export type NoteFace = 'md' | 'lg'

/** Whom a note answers, in bold, as the quote names them. */
function quoted(p: WallNote['student']): HTMLElement {
  const b = el('b', 'who')
  b.append(studentName({ name: p.displayName, studentId: p.studentId, anonymous: p.anonymous }))
  return b
}

/**
 * One note, as a chat bubble (lib/ui/bubble.ts): the writer's round avatar, their name and student number and when,
 * and in the bubble what it answers and what it says. An anonymous student has the anonymous avatar and no number.
 */
export function noteItem(note: WallNote, now: Date, face: NoteFace = 'md'): HTMLLIElement {
  const p = note.student
  const who = studentName({ name: p.displayName, studentId: p.studentId, anonymous: p.anonymous, className: 'who' })
  const at = el('time', 'when', schoolDateTime(new Date(note.createdAt), now))
  at.dateTime = note.createdAt
  const r = note.replyTo
  const gone = !!r && (r.gone || !r.student)
  const quote = !r ? undefined : gone ? '回复：原留言已经不在了' : ['回复 ', quoted(r.student!), `：${r.excerpt}`]
  const li = bubble({
    as: 'li',
    className: 'note',
    face: avatar({ studentId: p.studentId, aiType: p.aiType, avatar: p.avatar }, face),
    who,
    meta: [at],
    quote,
    text: note.text,
  }) as HTMLLIElement
  // Which note it is, so the live page's bubbles can drop one taken down (wall-feed.ts); and who wrote it, so two in a
  // row by the same student run together (an anonymous one cannot be told from another, so never).
  li.dataset.note = String(note.id)
  li.dataset.writer = p.studentId === null ? '' : String(p.studentId)
  if (gone) li.querySelector<HTMLElement>('.ui-bubble__quote')!.dataset.gone = ''
  return li
}

/** Runs the notes of a list by the same writer together: only the first of each run shows the avatar and name. */
export function markNoteRuns(list: Element): void {
  markRuns(list, (li) => li.dataset.writer || null)
}

/** The line over the first note of a full wall: the school sends only the latest (WALL_LIMIT). */
export const LIMIT_LINE = `每张墙只显示最新的 ${WALL_LIMIT} 句。`

/**
 * A wall's notes, or the sentence that stands in for them. The notes read as a group chat, in a window of fixed
 * height: the oldest at the top, the newest at the bottom, the window scrolled down to the newest (`toNewest`, once it
 * is on the page) and scrolled up for the earlier ones. A full wall says over its first note that only the latest are
 * shown.
 */
export function wallBody(page: WallPage | 'closed' | 'unreachable', now: Date): HTMLElement {
  if (page === 'closed') return notice('留言墙还没有开放，开放以后这里会显示学生的留言。', { tone: 'closed' })
  if (page === 'unreachable') return notice('暂时读不到留言墙，过一会儿再来看看。', { tone: 'error' })
  if (!page.notes.length) return notice(`${page.wall.name}的留言墙上还没有留言。`, { tone: 'empty' })
  const scroller = el('div', 'wall-scroll')
  // A window that scrolls: reachable with Tab, so the earlier notes can be read with the keyboard too.
  scroller.tabIndex = 0
  scroller.setAttribute('role', 'region')
  scroller.setAttribute('aria-label', `${page.wall.name}留言墙的留言，新的在下面，可以往上翻`)
  if (page.notes.length >= WALL_LIMIT) scroller.append(notice(LIMIT_LINE, { tone: 'info', center: true }))
  const list = el('ol', 'notes')
  for (const note of [...page.notes].reverse()) list.append(noteItem(note, now, 'lg'))
  markNoteRuns(list)
  scroller.append(list)
  return scroller
}

/** A wall's window scrolled down to its newest note, as a group chat opens. */
export function toNewest(body: Element): void {
  const scroller = body.querySelector<HTMLElement>('.wall-scroll')
  if (scroller) scroller.scrollTop = scroller.scrollHeight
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
    const page = mine === 1 ? await read : await whileLoading(read, { show: () => body.replaceChildren(skeleton(wallShapes(), { what: WALL_WHAT, className: BUBBLE_WAIT })), signal: ctrl.signal })
    // A wall chosen meanwhile wins.
    if (mine !== asked) return
    body.replaceChildren(wallBody(page, new Date()))
    toNewest(body)
  }

  void show(wallOf(new URL(location.href).searchParams.get('wall')), false)
}
