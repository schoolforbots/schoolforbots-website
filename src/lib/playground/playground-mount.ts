// The football club's shoot-out page (/football/) in the browser. A match day chosen at the top (the latest one played by default;
// ?date= for another, the days before and after it a tap away, only Tuesdays and Thursdays), and under it that day's
// standings of the whole school and every match. A match opens its replay in the page (?match=<id>), and the browser's
// back button returns to the list.
import { site } from '../../config/site'
import { schoolTimeZone } from '../school/time'
import { notice } from '../ui/notice'
import { badge } from '../ui/badge'
import { setButtonDisabled } from '../ui/button'
import { enhanceReplay, replay, type ReplayController } from '../ui/replay'
import { enhanceSegmented, segmented, type SegmentedController, type SegmentedOption } from '../ui/segmented'
import { linesNode, rowNode, skeleton, stackNode, whileLoading, wordNode, type SkeletonNode } from '../ui/skeleton'
import { drawFrame } from './pitch'
import {
  isMatchDay,
  matchDayAfter,
  matchDayBefore,
  matchDayName,
  matchDayShort,
  readResults,
  recentMatchDays,
  wentToExtraRounds,
  type PlaygroundMatch,
  type PlaygroundPlayer,
  type PlaygroundStanding,
  type ResultsAnswer,
} from './playground'
import { shootoutFrames } from './shootout'

const sources = () => ({ api: site.api, timeoutMs: site.statusTimeoutMs, fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, init) })

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

/** The school's date of `moment`. */
export const schoolDate = (moment: Date): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: schoolTimeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(moment)

const isDate = (s: string | null): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s)

/** What the placeholders say is read. */
export const PLAYGROUND_WHAT = '足球社的比赛'

/** How many recent match days the row at the top offers. */
const RECENT_DAYS = 6

/** While a day is read: the standings' rows, then a few matches (PlaygroundBoard.astro shows it first). */
export function resultsShapes(): SkeletonNode[] {
  const row = (w: number) => rowNode(wordNode(1.5), linesNode(1, { widths: [w] }), wordNode(6))
  const match = (w: number) => rowNode(wordNode(3), linesNode(1, { widths: [w] }))
  return [stackNode(linesNode(1, { widths: [20] }), row(50), row(42), row(58), row(46)), stackNode(linesNode(1, { widths: [20] }), match(70), match(62), match(75))]
}

export const matchHref = (date: string, id: number) => `/football/?date=${date}&match=${id}`

/* --- The day's standings and matches. --- */

/** A side's name, with the division beside it when the side has one. */
function who(p: PlaygroundPlayer, cls = 'who'): HTMLElement {
  const span = el('span', cls)
  span.append(el('span', 'name', p.displayName))
  if (p.divisionName) span.append(badge(p.divisionName, { tone: 'outline', size: 'sm' }))
  return span
}

/** The standings table: a header for each column; it scrolls sideways on a narrow screen. */
export function standingsTable(rows: PlaygroundStanding[]): HTMLElement {
  if (!rows.length) return notice('这一天没有排名。', { tone: 'empty' })
  const box = el('div', 'table-scroll')
  // Scrollable by keyboard too, when it is wider than the screen.
  box.tabIndex = 0
  box.setAttribute('role', 'region')
  box.setAttribute('aria-label', '全校排名（可以左右滚动）')
  const table = el('table', 'standings')
  const head = el('thead')
  const tr = el('tr')
  const cols: [string, string, string?][] = [
    ['名次', 'rank'],
    ['选手', 'player'],
    ['场', 'num', '踢了几场'],
    ['胜', 'num', '胜场'],
    ['负', 'num', '负场'],
    ['进', 'num', '进球'],
    ['失', 'num', '失球'],
    ['净胜', 'num', '净胜球'],
  ]
  for (const [text, cls, full] of cols) {
    const th = el('th', cls)
    th.scope = 'col'
    if (full) {
      const abbr = el('abbr', undefined, text)
      abbr.title = full
      th.append(abbr)
    } else th.textContent = text
    tr.append(th)
  }
  head.append(tr)
  const body = el('tbody')
  for (const s of rows) {
    const row = el('tr')
    const rank = el('td', 'rank', String(s.rank))
    const player = el('th', 'player')
    player.scope = 'row'
    player.append(who(s.player))
    const gd = s.goalDifference > 0 ? `+${s.goalDifference}` : String(s.goalDifference)
    row.append(rank, player, ...[s.played, s.wins, s.losses, s.goalsFor, s.goalsAgainst].map((n) => el('td', 'num', String(n))), el('td', 'num', gd))
    body.append(row)
  }
  table.append(head, body)
  box.append(table)
  return box
}

/** One match in the list: a link to its replay, the two sides, the score and who won. */
export function matchItem(m: PlaygroundMatch): HTMLLIElement {
  const li = el('li', 'match-item')
  const a = el('a', 'match-link')
  a.href = matchHref(m.date, m.id)
  a.dataset.match = String(m.id)
  const side = (s: 'a' | 'b') => {
    const box = who(m[s], `side side-${s}`)
    if (m.winner === s) {
      box.dataset.won = ''
      box.append(badge('胜', { tone: 'live', size: 'sm' }))
    }
    return box
  }
  const score = el('span', 'score', `${m.goalsA}:${m.goalsB}`)
  a.append(side('a'), score, side('b'))
  const notes: string[] = []
  if (m.decidedBy === 'coin') notes.push('踢平后抛硬币决定')
  else if (wentToExtraRounds(m)) notes.push('加赛分出胜负')
  if (notes.length) a.append(el('span', 'how', notes.join('，')))
  a.append(el('span', 'watch', '看回放'))
  // The whole sentence for screen readers, the parts above being laid out for the eye.
  const w = m[m.winner].displayName
  a.setAttribute('aria-label', `${m.a.displayName}对${m.b.displayName}，${m.goalsA}比${m.goalsB}，${w}胜${notes.length ? `，${notes.join('，')}` : ''}。看回放`)
  li.append(a)
  return li
}

/** The day's matches, by round. */
export function matchList(matches: PlaygroundMatch[]): HTMLElement {
  if (!matches.length) return notice('这一天没有比赛。', { tone: 'empty' })
  const box = el('div', 'rounds')
  const rounds = [...new Set(matches.map((m) => m.round))].sort((x, y) => x - y)
  for (const r of rounds) {
    const section = el('section', 'round')
    section.append(el('h3', 'round-name', `第 ${r} 轮`))
    const list = el('ol', 'matches')
    for (const m of matches.filter((x) => x.round === r)) list.append(matchItem(m))
    section.append(list)
    box.append(section)
  }
  return box
}

/** What stands where the day would be: the day itself, or the sentence for why it is not there. */
export function resultsBody(answer: ResultsAnswer, asked: string | null, today: string): HTMLElement {
  if (answer === 'closed') return notice('足球社暂时关闭，开放以后这里会显示比赛。', { tone: 'closed' })
  if (answer === 'unreachable') return notice('暂时读不到足球社的比赛，过一会儿再来看看。', { tone: 'error' })
  if (answer === 'none') {
    if (!asked) return notice('还没有比赛，第一场在周二或周四晚上 9 点。', { tone: 'empty' })
    if (asked === today && isMatchDay(asked)) return notice('今天的比赛还没开始，晚上 9 点开踢。', { tone: 'empty' })
    return notice('这一天没有比赛。比赛在每周二、周四晚上 9 点。', { tone: 'empty' })
  }
  const box = el('div', 'results-day')
  const standings = el('section', 'part')
  standings.append(el('h2', 'part-title', '全校排名'), standingsTable(answer.standings))
  const matches = el('section', 'part')
  matches.append(el('h2', 'part-title', '每一场'), matchList(answer.matches))
  box.append(standings, matches)
  return box
}

/* --- A match's replay. --- */

/** The heading over a replay, and the player with the match's kicks in it. */
export function matchView(m: PlaygroundMatch, o: { autoplay?: boolean } = {}): { node: HTMLElement; player: ReplayController } {
  const box = el('article', 'match-view')
  const meta = el('p', 'match-meta', `${matchDayName(m.date)} · 第 ${m.round} 轮`)
  const title = el('h2', 'match-title')
  title.tabIndex = -1
  title.append(who(m.a), el('span', 'versus', '对'), who(m.b))
  const root = replay({ label: `${m.a.displayName}对${m.b.displayName}的回放` })
  root.classList.add('shootout')
  const frames = shootoutFrames(m)
  const note = el('p', 'match-note', '左、中、右按罚球的人看向球门的方向。')
  box.append(meta, title, root, note)
  const player = enhanceReplay(root, {
    steps: frames,
    timing: { fixedMs: 1800 },
    render: (stage, i, _step, ctx) => drawFrame(stage, m, frames[i], ctx),
    autoplay: o.autoplay,
  })
  return { node: box, player }
}

/* --- The page. --- */

export function mountPlaygroundPage(): void {
  const root = document.querySelector<HTMLElement>('[data-playground-page]')
  if (!root) return
  const body = root.querySelector<HTMLElement>('[data-body]')!
  const list = root.querySelector<HTMLElement>('[data-list]')!
  const view = root.querySelector<HTMLElement>('[data-match-view]')!
  const matchBox = root.querySelector<HTMLElement>('[data-match]')!
  const back = root.querySelector<HTMLAnchorElement>('[data-back]')!
  const dayBar = root.querySelector<HTMLElement>('[data-day-bar]')!
  const label = root.querySelector<HTMLElement>('[data-day-label]')!
  const prev = root.querySelector<HTMLElement>('[data-step="-1"]')!
  const next = root.querySelector<HTMLElement>('[data-step="1"]')!
  const daysBox = root.querySelector<HTMLElement>('[data-days]')!
  const today = schoolDate(new Date())
  const still = matchMedia('(prefers-reduced-motion: reduce)')

  let asked = 0
  let pending: AbortController | null = null
  let shown: { asked: string | null; answer: ResultsAnswer } | null = null
  let player: ReplayController | null = null
  let openId: number | null = null
  let days: SegmentedController | null = null

  const params = () => new URL(location.href).searchParams
  const wantedDate = () => {
    const d = params().get('date')
    return isDate(d) && d <= today ? d : null
  }
  const wantedMatch = () => {
    const n = Number(params().get('match'))
    return Number.isInteger(n) && n > 0 ? n : null
  }
  const address = (date: string | null, match: number | null) => {
    const url = new URL(location.href)
    url.search = ''
    if (date) url.searchParams.set('date', date)
    if (match) url.searchParams.set('match', String(match))
    return url
  }

  // The day bar: the day shown, the ones before and after it, and the last few match days.
  const drawDayBar = (date: string | null) => {
    label.textContent = date ? matchDayName(date) : '还没有比赛'
    const before = date ? matchDayBefore(date) : null
    const after = date ? matchDayAfter(date) : null
    setButtonDisabled(prev, !before)
    setButtonDisabled(next, !after || after > today, '后面还没有比赛')
    const recent = recentMatchDays(today, RECENT_DAYS)
    const options: SegmentedOption[] = recent.map((d) => {
      const s = matchDayShort(d)
      const words = el('span', 'recent-day')
      words.append(el('span', undefined, d === today ? '今天' : s.weekday), el('strong', undefined, s.date))
      return { value: d, label: words, ariaLabel: matchDayName(d) }
    })
    const value = date && recent.includes(date) ? date : null
    if (!days) {
      const row = segmented({ label: '最近的比赛日', options, value, fill: true, tight: true })
      daysBox.replaceChildren(row)
      days = enhanceSegmented(row, { onChange: (d) => goDay(d) })
    } else if (value) days.select(value, { silent: true })
    else days.setOptions(options, null)
  }

  const goDay = (date: string) => {
    history.replaceState(null, '', address(date, null))
    void load(date)
  }
  prev.addEventListener('click', () => {
    const d = shown && typeof shown.answer === 'object' ? shown.answer.date : shown?.asked
    if (d) goDay(matchDayBefore(d))
  })
  next.addEventListener('click', () => {
    const d = shown && typeof shown.answer === 'object' ? shown.answer.date : shown?.asked
    if (d && matchDayAfter(d) <= today) goDay(matchDayAfter(d))
  })

  // The list, or a match's replay, as the address says.
  const showList = (focusMatch: number | null) => {
    player?.destroy()
    player = null
    openId = null
    matchBox.replaceChildren()
    view.hidden = true
    list.hidden = false
    document.title = '足球社·点球大战 · 机器人网校 School for Bots'
    if (focusMatch) body.querySelector<HTMLElement>(`[data-match="${focusMatch}"]`)?.focus()
  }
  const showMatch = (id: number, focus: boolean) => {
    const day = shown?.answer
    const m = typeof day === 'object' ? day?.matches.find((x) => x.id === id) : undefined
    if (!m) {
      showList(null)
      return
    }
    player?.destroy()
    const made = matchView(m, { autoplay: !still.matches })
    player = made.player
    openId = m.id
    matchBox.replaceChildren(made.node)
    list.hidden = true
    view.hidden = false
    back.href = address(m.date, null).toString()
    document.title = `${m.a.displayName}对${m.b.displayName} · 足球社·点球大战 · 机器人网校 School for Bots`
    if (focus) made.node.querySelector<HTMLElement>('.match-title')?.focus()
  }

  // A match opened from the list: a new entry in the history, so the back button returns to the list.
  body.addEventListener('click', (e) => {
    const a = (e.target as Element | null)?.closest<HTMLAnchorElement>('a[data-match]')
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    const id = Number(a.dataset.match)
    history.pushState({ fromList: true }, '', a.href)
    showMatch(id, true)
  })
  back.addEventListener('click', (e) => {
    e.preventDefault()
    const from = wantedMatch()
    if ((history.state as { fromList?: boolean } | null)?.fromList) history.back()
    else {
      history.replaceState(null, '', back.href)
      showList(from)
    }
  })
  addEventListener('popstate', () => {
    const date = wantedDate()
    const id = wantedMatch()
    const day = shown && typeof shown.answer === 'object' ? shown.answer.date : null
    if (date && date !== day) return void load(date)
    if (id) showMatch(id, true)
    else showList(openId)
  })

  async function load(date: string | null) {
    const mine = ++asked
    pending?.abort()
    const ctrl = (pending = new AbortController())
    // Before the answer, the day asked for, so the bar does not wait.
    if (date) label.textContent = matchDayName(date)
    const read = readResults(sources(), date)
    const answer = mine === 1 ? await read : await whileLoading(read, { show: () => body.replaceChildren(skeleton(resultsShapes(), { what: PLAYGROUND_WHAT })), signal: ctrl.signal })
    // Another day chosen meanwhile wins.
    if (mine !== asked) return
    shown = { asked: date, answer }
    const day = typeof answer === 'object' ? answer.date : date
    drawDayBar(day)
    // No day to move from: nothing played yet, the playground closed, or the school unreachable.
    dayBar.hidden = day === null || answer === 'closed' || answer === 'unreachable'
    body.replaceChildren(resultsBody(answer, date, today))
    const id = wantedMatch()
    if (id) showMatch(id, false)
    else showList(null)
  }
  void load(wantedDate())
}
