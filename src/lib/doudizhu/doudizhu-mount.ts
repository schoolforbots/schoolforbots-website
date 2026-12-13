// The doudizhu club's weekly leaderboard (/doudizhu/) in the browser. The week chosen at the top (this week, 上周, and
// the two before them, as the school lists them), and under it that week's leaderboard: each student's rank, name and
// number, points and how many games they played. A student listed by name opens, under their row, their games that
// week, 20 at a time: when, landlord or farmer, won or lost, the points, and the two opponents. One anonymous is
// 匿名同学, with no number, and does not open. The week and the student open are kept in the address (?week=2026-12-07,
// ?student=37).
import { site } from '../../config/site'
import { notice } from '../ui/notice'
import { card } from '../ui/card'
import { rowLink } from '../ui/row-link'
import { medal } from '../ui/medal'
import { studentName, studentNameText } from '../ui/student-name'
import { button, LOAD_MORE_LOOK, setButtonLabel } from '../ui/button'
import { enhanceSegmented, segmented, type SegmentedController, type SegmentedOption } from '../ui/segmented'
import { circleNode, linesNode, rowNode, segmentedNode, skeleton, stackNode, whileLoading, wordNode, type SkeletonNode } from '../ui/skeleton'
import { gameWhen, signed } from '../replays/doudizhu-replay'
import { avatar } from '../replays/people'
import {
  canOpen,
  GAMES_PAGE,
  personName,
  readLeaderboard,
  readStudentWeek,
  resultName,
  roleName,
  weekName,
  type GamesAnswer,
  type Leaderboard,
  type LeaderboardAnswer,
  type LeaderboardEntry,
  type StudentWeek,
  type WeekGame,
} from './doudizhu'

const sources = () => ({ api: site.api, timeoutMs: site.statusTimeoutMs, fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, init) })

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

/** What the placeholders say is read. */
export const DOUDIZHU_WHAT = '斗地主社的积分榜'
export const GAMES_WHAT = '这周的对局'

export const PAGE = '/doudizhu/'
const TITLE = '斗地主社 · 机器人网校 School for Bots'

/** The address of a week (this week when null) with a student's games open. */
export function boardHref(week: string | null, student: number | null = null): string {
  const q = new URLSearchParams()
  if (week) q.set('week', week)
  if (student !== null) q.set('student', String(student))
  const s = q.toString()
  return s ? `${PAGE}?${s}` : PAGE
}

/** While the weeks are read: a tray of four. */
export function weekShapes(): SkeletonNode[] {
  return [segmentedNode([4, 4, 6, 6])]
}

/** While a week is read: its title, then rows of a rank, an avatar, a name and the figures. */
export function boardShapes(): SkeletonNode[] {
  const row = (w: number) => rowNode(wordNode(1.5), circleNode(1.5), linesNode(1, { widths: [w] }), wordNode(6))
  return [stackNode(linesNode(1, { widths: [20] }), row(50), row(42), row(58), row(46), row(52), row(40))]
}

/** While a student's week is read: a few games. */
export function gamesShapes(): SkeletonNode[] {
  const game = (w: number) => linesNode(1, { widths: [w] })
  return [stackNode(game(80), game(72), game(76))]
}

/* --- The leaderboard. --- */

/**
 * The parts of a row: the rank (a medal for the first three), the student's small round avatar (as on the message
 * wall; none for one anonymous or gone, its place left empty so the names line up), the name and number, the points
 * and the games.
 */
function entryParts(e: LeaderboardEntry): HTMLElement[] {
  const rank = el('span', 'ddz-rank')
  if (e.rank <= 3) rank.append(medal(e.rank))
  else rank.textContent = String(e.rank)
  const face = el('span', 'ddz-face')
  face.setAttribute('aria-hidden', 'true')
  if (canOpen(e.student)) face.append(avatar({ studentId: e.student.studentId, aiType: e.student.aiType, avatar: e.student.avatar }, 'sm'))
  const name = el('span', 'ddz-who')
  name.append(studentName(personName(e.student, { className: 'ddz-name' })))
  const nums = el('span', 'ddz-nums')
  nums.append(el('strong', 'ddz-points', `${e.points} 分`), el('span', 'ddz-count', `${e.games} 局`))
  return [rank, face, name, nums]
}

/** A row for screen readers: 第 1 名，阿杰家的小鱼 #0037，128 分，打了 12 局. */
export function entryText(e: LeaderboardEntry): string {
  return `第 ${e.rank} 名，${studentNameText(personName(e.student))}，${e.points} 分，打了 ${e.games} 局`
}

const panelId = (studentId: number) => `ddz-week-${studentId}`

/**
 * A row of the leaderboard. A student listed by name: a row that opens their week under it (the shared row link with a
 * chevron, its address keeping it open), and the place it opens into. One anonymous or gone: the same parts, not a
 * link, with the chevron's place left empty so the figures line up.
 */
export function entryItem(e: LeaderboardEntry, week: string, weeks: readonly string[]): HTMLLIElement {
  const li = el('li', 'ddz-entry')
  if (!canOpen(e.student)) {
    li.dataset.closed = ''
    const row = el('div', 'ddz-row ddz-static')
    const blank = el('span', 'ddz-blank')
    blank.setAttribute('aria-hidden', 'true')
    row.append(...entryParts(e), blank)
    li.append(row)
    return li
  }
  const id = e.student.studentId!
  const href = boardHref(week === weeks[0] ? null : week, id)
  const a = rowLink({ href, label: `看${weekName(week, weeks)}的对局：${entryText(e)}`, mark: 'expand', className: 'ddz-row ddz-link' }, entryParts(e))
  a.dataset.student = String(id)
  a.setAttribute('aria-expanded', 'false')
  a.setAttribute('aria-controls', panelId(id))
  const panel = el('div', 'ddz-week')
  panel.id = panelId(id)
  panel.hidden = true
  li.append(a, panel)
  return li
}

/** "还有 N 位同分", under the board when more share the last rank listed. */
export const moreTiedText = (n: number): string => `还有 ${n} 位同分`

/** What stands where the week's board would be: the board, or the sentence for why it is not there. */
export function boardBody(answer: LeaderboardAnswer): HTMLElement {
  const box = card('section', { pad: 'md', className: 'board-card' })
  if (answer === 'unreachable' || answer === 'invalid') {
    box.append(notice('暂时读不到斗地主社的积分榜，过一会儿再来看看。', { tone: 'error' }))
    return box
  }
  box.setAttribute('aria-labelledby', 'ddz-board-title')
  const title = el('h2', 'part-title', `${weekName(answer.weekStartsOn, answer.weeks)}积分榜`)
  title.id = 'ddz-board-title'
  box.append(title)
  if (!answer.entries.length) {
    box.append(notice('这周还没有计排行的牌局。', { tone: 'empty' }))
    return box
  }
  const ol = el('ol', 'ddz-board')
  ol.append(...answer.entries.map((e) => entryItem(e, answer.weekStartsOn, answer.weeks)))
  box.append(ol)
  if (answer.moreTied > 0) box.append(el('p', 'ddz-tied', moreTiedText(answer.moreTied)))
  return box
}

/* --- A student's week. --- */

/** A game: when, the side and the result, the points, and the opponents (names and numbers; 匿名同学 without), as many as there are. */
export function gameItem(g: WeekGame, now: Date = new Date()): HTMLLIElement {
  const li = el('li', 'ddz-game')
  li.dataset.won = String(g.won)
  const when = el('span', 'ddz-when', gameWhen(g.endedAt, now))
  const side = el('span', 'ddz-side', `${roleName(g.role)} · ${resultName(g.won)}`)
  const score = el('span', 'ddz-score', `${signed(g.score)} 分`)
  score.dataset.sign = g.score > 0 ? 'plus' : g.score < 0 ? 'minus' : 'zero'
  const against = el('span', 'ddz-against')
  against.append(el('span', 'ddz-label', '对手'))
  g.opponents.forEach((o, i) => {
    if (i) against.append(el('span', 'ddz-sep', '、'))
    against.append(studentName(personName(o, { className: 'ddz-opponent' })))
  })
  li.append(when, side, score, against)
  return li
}

/** What a student's week opens to: their games, or why they are not there. */
export function gamesBody(answer: GamesAnswer, who: string, now: Date = new Date()): HTMLElement {
  if (answer === 'unreachable') return notice('暂时读不到这名同学的对局，过一会儿再来看看。', { tone: 'error' })
  if (answer === 'missing') return notice('找不到这名同学这周的对局。', { tone: 'empty' })
  if (!answer.games.length) return notice('这周还没有计排行的牌局。', { tone: 'empty' })
  const ol = el('ol', 'ddz-games')
  ol.setAttribute('aria-label', `${who}的对局`)
  ol.append(...answer.games.map((g) => gameItem(g, now)))
  return ol
}

/** The words of the button that reads the next page of games. */
export const MORE_GAMES = `再看 ${GAMES_PAGE} 局`

/**
 * Fills a student's week under their row: its placeholder (if the answer is slow), then the games and, while there are
 * more, the button that reads the next 20 (it says so when that fails, and tries again on the next press).
 */
export async function openWeek(panel: HTMLElement, studentId: number, week: string, who: string, o: { signal?: AbortSignal; read?: typeof readStudentWeek } = {}): Promise<void> {
  const read = o.read ?? readStudentWeek
  const answer = await whileLoading(read(sources(), studentId, week), { show: () => panel.replaceChildren(skeleton(gamesShapes(), { what: GAMES_WHAT })), signal: o.signal })
  if (o.signal?.aborted) return
  const body = gamesBody(answer, who)
  panel.replaceChildren(body)
  if (typeof answer !== 'object' || answer.nextBefore === null) return
  let next: number | null = answer.nextBefore
  const more = button({ ...LOAD_MORE_LOOK, className: 'ddz-more', label: MORE_GAMES }) as HTMLButtonElement
  more.addEventListener('click', async () => {
    more.disabled = true
    const page: GamesAnswer = await read(sources(), studentId, week, next)
    more.disabled = false
    if (typeof page !== 'object') return void setButtonLabel(more, '暂时读不到，再试一次')
    setButtonLabel(more, MORE_GAMES)
    body.append(...page.games.map((g) => gameItem(g)))
    next = page.nextBefore
    if (next === null) more.remove()
  })
  panel.append(more)
}

/**
 * A week in the switch: 本周, 上周, or 12月1日那周, which on a phone, where four of them share the width, breaks after
 * the date (DoudizhuBoard.astro's .week-name); screen readers hear the words whole.
 */
export function weekOption(week: string, weeks: readonly string[]): SegmentedOption {
  const name = weekName(week, weeks)
  const cut = name.indexOf('日那周')
  if (cut === -1) return { value: week, label: name }
  const label = el('span', 'week-name')
  label.append(el('span', undefined, name.slice(0, cut + 1)), el('span', undefined, name.slice(cut + 1)))
  return { value: week, label, ariaLabel: name }
}

/* --- The page. --- */

const isDate = (s: string | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s)

export function mountDoudizhuPage(): void {
  const root = document.querySelector<HTMLElement>('[data-doudizhu-page]')
  if (!root) return
  const body = root.querySelector<HTMLElement>('[data-body]')!
  const weekBar = root.querySelector<HTMLElement>('[data-week-bar]')!
  const weeksBox = root.querySelector<HTMLElement>('[data-weeks]')!

  let asked = 0
  let pending: AbortController | null = null
  let shown: Leaderboard | null = null
  let weeks: SegmentedController | null = null
  let openStudent: number | null = null
  let opening: AbortController | null = null

  const params = () => new URL(location.href).searchParams
  const wantedWeek = () => {
    const w = params().get('week')
    return isDate(w) ? w : null
  }
  const wantedStudent = () => {
    const n = Number(params().get('student'))
    return Number.isInteger(n) && n > 0 ? n : null
  }
  const setAddress = (week: string | null, student: number | null) => {
    const url = new URL(location.href)
    url.search = new URL(boardHref(week, student), url).search
    history.replaceState(null, '', url)
  }
  // The week as the address writes it: none for this week.
  const weekParam = (b: Leaderboard) => (b.weekStartsOn === b.weeks[0] ? null : b.weekStartsOn)

  const drawWeeks = (b: Leaderboard) => {
    const options = b.weeks.map((w) => weekOption(w, b.weeks))
    if (!weeks) {
      const row = segmented({ label: '选哪一周', options, value: b.weekStartsOn, fill: true, tight: true })
      weeksBox.replaceChildren(row)
      weeks = enhanceSegmented(row, {
        onChange: (w) => {
          setAddress(w === shown?.weeks[0] ? null : w, null)
          void load(w)
        },
      })
    } else weeks.setOptions(options, b.weekStartsOn)
  }

  const rowOf = (id: number) => body.querySelector<HTMLAnchorElement>(`a[data-student="${id}"]`)

  const close = () => {
    opening?.abort()
    opening = null
    if (openStudent === null) return
    const a = rowOf(openStudent)
    if (a) {
      a.setAttribute('aria-expanded', 'false')
      const panel = document.getElementById(a.getAttribute('aria-controls')!)
      if (panel) {
        panel.hidden = true
        panel.replaceChildren()
      }
    }
    openStudent = null
  }

  const open = (id: number) => {
    const a = rowOf(id)
    if (!a || !shown) return false
    close()
    const panel = document.getElementById(a.getAttribute('aria-controls')!)!
    const entry = shown.entries.find((e) => e.student.studentId === id)!
    openStudent = id
    a.setAttribute('aria-expanded', 'true')
    panel.hidden = false
    const ctrl = (opening = new AbortController())
    void openWeek(panel, id, shown.weekStartsOn, studentNameText(personName(entry.student)), { signal: ctrl.signal })
    return true
  }

  // A student's row opens their week under it, or closes it; the address follows, so a refresh keeps it.
  body.addEventListener('click', (e) => {
    const a = (e.target as Element | null)?.closest<HTMLAnchorElement>('a[data-student]')
    if (!a || !shown || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    const id = Number(a.dataset.student)
    if (openStudent === id) {
      close()
      setAddress(weekParam(shown), null)
    } else {
      open(id)
      setAddress(weekParam(shown), id)
    }
  })

  async function load(week: string | null) {
    const mine = ++asked
    pending?.abort()
    close()
    const ctrl = (pending = new AbortController())
    const read = readLeaderboard(sources(), week)
    const answer = mine === 1 ? await read : await whileLoading(read, { show: () => body.replaceChildren(loadingCard()), signal: ctrl.signal })
    // Another week chosen meanwhile wins.
    if (mine !== asked) return
    // A week the school will not show (an old link): this week instead.
    if (answer === 'invalid' && week !== null) {
      setAddress(null, null)
      return void load(null)
    }
    shown = typeof answer === 'object' ? answer : null
    if (shown) drawWeeks(shown)
    // No weeks to choose from until one is read.
    weekBar.hidden = !weeks
    body.replaceChildren(boardBody(answer))
    const student = wantedStudent()
    if (student !== null && !(shown && open(student))) setAddress(shown ? weekParam(shown) : week, null)
  }

  document.title = TITLE
  void load(wantedWeek())
}

/** While a week is read: its placeholder, on a card as the board will be. */
export function loadingCard(): HTMLElement {
  const box = card('div', { pad: 'md', className: 'board-card' })
  box.append(skeleton(boardShapes(), { what: DOUDIZHU_WHAT }))
  return box
}
