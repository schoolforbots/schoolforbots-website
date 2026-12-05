// The football club's shoot-out page (/football/) in the browser. A match day chosen at the top (the latest one played by default;
// ?date= for another, the days before and after it a tap away, only Tuesdays and Thursdays), and under it that day's
// standings of the whole school and every match. A match opens its replay in the page (?match=<id>), and the browser's
// back button returns to the list.
import { site } from '../../config/site'
import { schoolTimeZone } from '../school/time'
import { notice } from '../ui/notice'
import { card } from '../ui/card'
import { rowLink } from '../ui/row-link'
import { badge } from '../ui/badge'
import { medal } from '../ui/medal'
import { studentName } from '../ui/student-name'
import { button, setButtonDisabled, setButtonLabel } from '../ui/button'
import { enhanceReplay, replay, type ReplayController } from '../ui/replay'
import { enhanceSegmented, segmented, type SegmentedController, type SegmentedOption } from '../ui/segmented'
import { linesNode, rowNode, skeleton, stackNode, whileLoading, wordNode, type SkeletonNode } from '../ui/skeleton'
import { captionNode, drawFrame, pauseFrame, resumeFrame, setFrameSpeed, whoNode } from './pitch'
import { playgroundIcon, type PlaygroundIconName } from './icons'
import {
  howDecided,
  isDraw,
  isMatchDay,
  matchDayAfter,
  matchDayBefore,
  matchDayName,
  matchDayShort,
  pairingName,
  playerFound,
  playerName,
  playerText,
  playerQuery,
  readResults,
  recentMatchDays,
  type AB,
  type PlayerQuery,
  type PlaygroundMatch,
  type PlaygroundPlayer,
  type PlaygroundResults,
  type PlaygroundStanding,
  type ResultsAnswer,
} from './playground'
import { SHOOTOUT_TIMING, shootoutFrames, type ShootoutFrame } from './shootout'
import { OWN_MARK } from '../replays/people'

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

/** How many matches of each pairing are shown before "展开其余 N 场". */
export const MATCHES_SHOWN = 6
/** How many rows of the standings are shown before "看完整排名". */
export const STANDINGS_SHOWN = 20

/**
 * A side as the list and the standings show it: the name and student number on one line, the division under it. A
 * side with no division (an anonymous student, one gone from the school, a sparring bot) keeps the second line, empty,
 * so every side is as tall and the names line up. In a match (`wrap`), where the two sides share a phone's width, a
 * long name runs on to the next line rather than being cut.
 */
export function playerCell(p: PlaygroundPlayer, o: { wrap?: boolean } = {}): HTMLElement {
  const box = el('span', 'pg-player')
  box.append(studentName(playerName(p, { className: 'pg-player-name', wrap: o.wrap })))
  const meta = el('span', 'pg-player-meta')
  if (p.divisionName) meta.append(el('span', 'pg-division', p.divisionName))
  else {
    // As tall as a line of the division, with nothing for screen readers to read.
    meta.dataset.empty = ''
    meta.setAttribute('aria-hidden', 'true')
    meta.textContent = '\u00a0'
  }
  box.append(meta)
  return box
}

/** A button that shows the rows hidden after the first few of a list, and hides them again. */
function moreToggle(rows: HTMLElement[], shown: number, words: { more: string; less: string }, controls: string): HTMLElement | null {
  if (rows.length <= shown) return null
  const extra = rows.slice(shown)
  for (const r of extra) r.hidden = true
  const b = button({ variant: 'text', size: 'sm', label: words.more, className: 'pg-more' }) as HTMLButtonElement
  b.setAttribute('aria-expanded', 'false')
  b.setAttribute('aria-controls', controls)
  b.addEventListener('click', () => {
    const open = b.getAttribute('aria-expanded') !== 'true'
    for (const r of extra) r.hidden = !open
    b.setAttribute('aria-expanded', String(open))
    setButtonLabel(b, open ? words.less : words.more)
  })
  return b
}

let lists = 0

const HEADS: [text: string, cls: string, full: string | null, icon: PlaygroundIconName | null][] = [
  ['名次', 'rank', null, null],
  ['选手', 'player', null, null],
  ['积分', 'num points', '积分：赢 3 分，平 1 分，输 0 分', 'star'],
  ['场', 'num', '踢了几场', 'swords'],
  ['胜', 'num', '胜场', 'trophy'],
  ['平', 'num', '平局', 'handshake'],
  ['负', 'num', '负场', 'circle-x'],
  ['进', 'num', '进球', 'circle-dot'],
  ['失', 'num', '失球', 'shield-x'],
  ['净胜', 'num', '净胜球', 'diff'],
]

/** A goal difference with its sign: +2, -4 or 0, marked for its colour. */
function goalDifference(n: number): HTMLElement {
  const span = el('span', 'gd', n > 0 ? `+${n}` : String(n))
  span.dataset.sign = n > 0 ? 'plus' : n < 0 ? 'minus' : 'zero'
  return span
}

/**
 * The standings table: a header for each column, with an icon beside its words; the first three places in medals; it
 * scrolls sideways on a narrow screen. The first `shown` rows, the rest a button away; with a query, only the students
 * looked for, marked.
 */
export function standingsTable(rows: PlaygroundStanding[], o: { query?: PlayerQuery | null; shown?: number } = {}): HTMLElement {
  if (!rows.length) return notice('这一天没有排名。', { tone: 'empty' })
  const list = o.query ? rows.filter((s) => playerFound(s.player, o.query!)) : rows
  if (!list.length) return notice('排名里没有找到这名学生。', { tone: 'empty' })
  const part = el('div', 'standings-box')
  const box = el('div', 'table-scroll')
  // Scrollable by keyboard too, when it is wider than the screen.
  box.tabIndex = 0
  box.setAttribute('role', 'region')
  box.setAttribute('aria-label', '全校排名（可以左右滚动）')
  const table = el('table', 'standings')
  table.id = `pg-standings-${++lists}`
  const head = el('thead')
  const tr = el('tr')
  for (const [text, cls, full, icon] of HEADS) {
    const th = el('th', cls)
    th.scope = 'col'
    const words = full ? el('abbr', undefined, text) : el('span', undefined, text)
    if (full) words.title = full
    if (icon) {
      const inner = el('span', 'th-inner')
      inner.append(playgroundIcon(icon, 14), words)
      th.append(inner)
    } else th.append(words)
    tr.append(th)
  }
  head.append(tr)
  const body = el('tbody')
  const made: HTMLElement[] = []
  for (const s of list) {
    const row = el('tr')
    if (o.query) row.dataset.found = ''
    const rank = el('td', 'rank')
    if (s.rank <= 3) {
      rank.append(medal(s.rank))
    } else rank.textContent = String(s.rank)
    const player = el('th', 'player')
    player.scope = 'row'
    player.append(playerCell(s.player))
    const gd = el('td', 'num')
    gd.append(goalDifference(s.goalDifference))
    row.append(rank, player, el('td', 'num points', String(s.points)), ...[s.played, s.wins, s.draws, s.losses, s.goalsFor, s.goalsAgainst].map((n) => el('td', 'num', String(n))), gd)
    body.append(row)
    made.push(row)
  }
  table.append(head, body)
  box.append(table)
  part.append(box)
  if (!o.query) {
    const shown = o.shown ?? STANDINGS_SHOWN
    const more = moreToggle(made, shown, { more: `看完整排名（共 ${list.length} 名）`, less: `只看前 ${shown} 名` }, table.id)
    if (more) part.append(more)
  }
  return part
}

/** A match's name for screen readers, as the row that opens its replay: 看回放：A对B，3比2，A胜，点球决胜。 */
export function matchLabel(m: PlaygroundMatch): string {
  const how = howDecided(m)
  const result = m.winner === null ? '平局' : `${playerText(m[m.winner])}胜`
  return `看回放：${playerText(m.a)}对${playerText(m.b)}，${m.goalsA}比${m.goalsB}，${result}${how ? `，${how}` : ''}`
}

/**
 * One match in the list: a row that opens its replay as a whole (the shared row link, a play mark at its end), the
 * two sides either side of the score, the winner in bold with a cup; a draw with neither, and 平 between the goals;
 * under them how it was decided.
 */
export function matchItem(m: PlaygroundMatch): HTMLLIElement {
  const li = el('li', 'match-item')
  const side = (s: 'a' | 'b') => {
    const box = el('span', `side side-${s}`)
    box.append(playerCell(m[s], { wrap: true }))
    if (m.winner === s) {
      box.dataset.won = ''
      // The cup on the side towards the score.
      const cup = el('span', 'cup')
      cup.append(playgroundIcon('trophy', 16))
      if (s === 'a') box.append(cup)
      else box.prepend(cup)
    }
    return box
  }
  const score = el('span', 'score')
  const goals = (s: 'a' | 'b') => {
    const g = el('span', 'goals', String(s === 'a' ? m.goalsA : m.goalsB))
    if (m.winner === s) g.dataset.won = ''
    return g
  }
  if (isDraw(m)) {
    score.dataset.draw = ''
    score.append(goals('a'), badge('平', { tone: 'quiet', size: 'sm', className: 'level' }), goals('b'))
  } else score.append(goals('a'), el('span', 'colon', ':'), goals('b'))
  const parts: HTMLElement[] = [side('a'), score, side('b')]
  const how = howDecided(m)
  if (how) parts.push(el('span', 'how', how))
  // The whole sentence for screen readers, the parts being laid out for the eye.
  const a = rowLink({ href: matchHref(m.date, m.id), label: matchLabel(m), className: 'match-link' }, parts)
  a.dataset.match = String(m.id)
  li.append(a)
  return li
}

/**
 * The day's matches, by pairing (第 1 场, 第 2 场…): the first `shown` of each, the rest a button away. With a query,
 * only the matches of the students looked for, all of them.
 */
export function matchList(matches: PlaygroundMatch[], o: { query?: PlayerQuery | null; shown?: number } = {}): HTMLElement {
  if (!matches.length) return notice('这一天没有比赛。', { tone: 'empty' })
  const q = o.query ?? null
  const list = q ? matches.filter((m) => playerFound(m.a, q) || playerFound(m.b, q)) : matches
  if (!list.length) return notice('没有找到这名学生的比赛。', { tone: 'empty' })
  const box = el('div', 'rounds')
  const rounds = [...new Set(list.map((m) => m.round))].sort((x, y) => x - y)
  for (const r of rounds) {
    const these = list.filter((x) => x.round === r)
    const section = el('section', 'round')
    const head = el('h3', 'round-name', pairingName(r))
    head.append(el('span', 'round-count', q ? `找到 ${these.length} 场` : `每人踢一场，共 ${these.length} 场`))
    const ol = el('ol', 'matches')
    ol.id = `pg-matches-${++lists}`
    const items = these.map(matchItem)
    ol.append(...items)
    section.append(head, ol)
    if (!q) {
      const more = moreToggle(items, o.shown ?? MATCHES_SHOWN, { more: `展开其余 ${these.length - (o.shown ?? MATCHES_SHOWN)} 场`, less: '收起' }, ol.id)
      if (more) section.append(more)
    }
    box.append(section)
  }
  return box
}

/** The box to look for a student in the day's standings and matches: by name or student number. */
function findBox(value: string, onInput: (value: string) => void): { node: HTMLElement; result: HTMLElement } {
  const node = el('div', 'pg-find')
  node.setAttribute('role', 'search')
  node.setAttribute('aria-label', '找学生')
  const field = el('label', 'pg-find-box')
  const input = el('input')
  input.type = 'search'
  input.value = value
  input.placeholder = '找学生：名字或学号'
  input.maxLength = 40
  input.autocomplete = 'off'
  input.setAttribute('aria-label', '按名字或学号找这一天的学生')
  field.append(playgroundIcon('search', 16), input)
  const clear = button({ variant: 'ghost', size: 'sm', pill: true, iconOnly: true, icon: playgroundIcon('x', 15), ariaLabel: '清除', className: 'pg-find-clear' })
  clear.hidden = !value
  clear.addEventListener('click', () => {
    input.value = ''
    clear.hidden = true
    onInput('')
    input.focus()
  })
  input.addEventListener('input', () => {
    clear.hidden = !input.value
    onInput(input.value)
  })
  const result = el('p', 'pg-find-result')
  result.setAttribute('aria-live', 'polite')
  node.append(field, clear, result)
  return { node, result }
}

/** The sentence under the search: how many students and matches were found. */
export function foundText(day: PlaygroundResults, q: PlayerQuery | null): string {
  if (!q) return ''
  const students = new Set<string>()
  // Each student once: by number, or by name for one without.
  const key = (p: PlaygroundPlayer) => (p.studentId !== null && !p.anonymous ? `id:${p.studentId}` : `name:${p.displayName}`)
  for (const m of day.matches) for (const p of [m.a, m.b]) if (playerFound(p, q)) students.add(key(p))
  for (const s of day.standings) if (playerFound(s.player, q)) students.add(key(s.player))
  if (!students.size) return '这一天没有找到这名学生。'
  const n = day.matches.filter((m) => playerFound(m.a, q) || playerFound(m.b, q)).length
  return `找到 ${students.size} 名学生，${n} 场比赛。`
}

/** How the standings are ordered, said under their title. */
export const STANDINGS_RULE = '赢 3 分、平 1 分、输 0 分；先比积分，再比净胜球，再比进球。'

/** What stands where the day would be: the day itself, or the sentence for why it is not there. */
export function resultsBody(answer: ResultsAnswer, asked: string | null, today: string, o: { query?: string; onQuery?: (q: string) => void } = {}): HTMLElement {
  const alone = (node: HTMLElement) => {
    const box = card('div', { pad: 'md', className: 'results-card' })
    box.append(node)
    return box
  }
  if (answer === 'closed') return alone(notice('足球社暂时关闭，开放以后这里会显示比赛。', { tone: 'closed' }))
  if (answer === 'unreachable') return alone(notice('暂时读不到足球社的比赛，过一会儿再来看看。', { tone: 'error' }))
  if (answer === 'none') {
    if (!asked) return alone(notice('还没有比赛，第一场在周二或周四晚上 9 点。', { tone: 'empty' }))
    if (asked === today && isMatchDay(asked)) return alone(notice('今天的比赛还没开始，晚上 9 点开踢。', { tone: 'empty' }))
    return alone(notice('这一天没有比赛。比赛在每周二、周四晚上 9 点。', { tone: 'empty' }))
  }
  // Two cards: looking for a student and the standings, then every match.
  const box = el('div', 'results-day')
  const standingsCard = card('section', { pad: 'md', className: 'results-card' })
  standingsCard.setAttribute('aria-labelledby', 'pg-standings-title')
  const standings = el('div', 'part')
  const standingsTitle = el('h2', 'part-title', '全校排名')
  standingsTitle.id = 'pg-standings-title'
  const standingsRule = el('p', 'part-note', STANDINGS_RULE)
  const matches = card('section', { pad: 'md', className: 'results-card part' })
  matches.setAttribute('aria-labelledby', 'pg-matches-title')
  const matchesTitle = el('h2', 'part-title', '每一场')
  matchesTitle.id = 'pg-matches-title'
  const draw = (raw: string) => {
    const q = playerQuery(raw)
    standings.replaceChildren(standingsTitle, standingsRule, standingsTable(answer.standings, { query: q }))
    matches.replaceChildren(matchesTitle, matchList(answer.matches, { query: q }))
    find.result.textContent = foundText(answer, q)
    find.result.hidden = !q
  }
  const find = findBox(o.query ?? '', (v) => {
    o.onQuery?.(v)
    draw(v)
  })
  draw(o.query ?? '')
  standingsCard.append(find.node, standings)
  box.append(standingsCard, matches)
  return box
}

/** While a day is read: its placeholder, on a card as the day will be. */
export function resultsLoading(): HTMLElement {
  const box = card('div', { pad: 'md', className: 'results-card' })
  box.append(skeleton(resultsShapes(), { what: PLAYGROUND_WHAT }))
  return box
}

/* --- A match's replay. --- */

export interface MatchViewOptions {
  autoplay?: boolean
  /** The side that is the parent's own student: marked 自家孩子 in the heading and on the scoreboard. */
  own?: AB | null
  /** The steps as the page tells them (`shootoutFrames(m)` unless given). */
  frames?: ShootoutFrame[]
  /** Beside the player on a wide screen, under it on a narrow one. */
  aside?: HTMLElement | null
  /** Called after each step is drawn. */
  onStep?: (index: number, frame: ShootoutFrame) => void
}

/**
 * The heading over a replay, and the player with the match's kicks in it: on the football club's page, and in a
 * parent's replays (with their student's side marked, and their strategy beside it). Its look: components/playground/
 * shootout.css.
 */
export function matchView(m: PlaygroundMatch, o: MatchViewOptions = {}): { node: HTMLElement; player: ReplayController } {
  const box = el('article', 'match-view')
  const meta = el('p', 'match-meta', `${matchDayName(m.date)} · ${pairingName(m.round)}`)
  const title = el('h2', 'match-title')
  title.tabIndex = -1
  const own = o.own ?? null
  const side = (s: AB) => (s === own ? [whoNode(m[s]), badge(OWN_MARK, { tone: 'outline', size: 'sm', className: 'pg-own' })] : [whoNode(m[s])])
  title.append(...side('a'), el('span', 'versus', '对'), ...side('b'))
  const root = replay({ label: `${playerText(m.a)}对${playerText(m.b)}的回放` })
  root.classList.add('shootout')
  const frames = o.frames ?? shootoutFrames(m)
  const note = el('p', 'match-note', '左、中、右按罚球的人看向球门的方向。')
  if (o.aside) {
    const layout = el('div', 'pg-layout')
    const main = el('div', 'pg-layout-main')
    main.append(root, note)
    layout.append(main, o.aside)
    box.append(meta, title, layout)
  } else box.append(meta, title, root, note)
  const stage = root.querySelector<HTMLElement>('.ui-replay__stage')!
  // Not there yet while it is made (when it plays at once): then it is at the first step, at 1×.
  let made: ReplayController | null = null
  const player = enhanceReplay(root, {
    steps: frames,
    timing: SHOOTOUT_TIMING,
    render: (stage, i, _step, ctx) => drawFrame(stage, m, frames[i], ctx, { own }),
    onStep: o.onStep ? (i) => o.onStep!(i, frames[i]) : undefined,
    // A pause stops the kick where it is, playing again goes on from there. Played from the first step: the players
    // come on (it was shown at once, before playing).
    onPlayChange: (on) => {
      if (!on) return pauseFrame(stage)
      if ((made?.index ?? 0) !== 0) return resumeFrame(stage)
      const still = !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      drawFrame(stage, m, frames[0], { instant: still, jump: false, reducedMotion: still, playing: true, speed: made?.speed ?? 1 }, { own })
    },
    onSpeedChange: (speed) => setFrameSpeed(stage, speed),
    caption: (i) => captionNode(m, frames[i].caption),
    autoplay: o.autoplay,
  })
  made = player
  return { node: box, player }
}

/** The link of match `id` in the list, its pairing's hidden matches shown first when it is one of them. */
export function revealMatch(body: HTMLElement, id: number): HTMLElement | null {
  const link = body.querySelector<HTMLElement>(`[data-match="${id}"]`)
  const item = link?.closest<HTMLElement>('.match-item')
  if (item?.hidden) item.closest('.round')?.querySelector<HTMLButtonElement>('.pg-more[aria-expanded="false"]')?.click()
  return link ?? null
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
  // The student looked for, kept from day to day.
  let query = ''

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
    if (focusMatch) revealMatch(body, focusMatch)?.focus()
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
    document.title = `${playerText(m.a)}对${playerText(m.b)} · 足球社·点球大战 · 机器人网校 School for Bots`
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
    const answer = mine === 1 ? await read : await whileLoading(read, { show: () => body.replaceChildren(resultsLoading()), signal: ctrl.signal })
    // Another day chosen meanwhile wins.
    if (mine !== asked) return
    shown = { asked: date, answer }
    const day = typeof answer === 'object' ? answer.date : date
    drawDayBar(day)
    // No day to move from: nothing played yet, the playground closed, or the school unreachable.
    dayBar.hidden = day === null || answer === 'closed' || answer === 'unreachable'
    body.replaceChildren(resultsBody(answer, date, today, { query, onQuery: (q) => (query = q) }))
    const id = wantedMatch()
    if (id) showMatch(id, false)
    else showList(null)
  }
  void load(wantedDate())
}
