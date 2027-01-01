// The poetry club page (/poetry/), one day at a time. The day is in the bar at the
// top and in the address (?date=2026-11-29); everything under it is of that day:
// its chain poems (today also the one being written) and its 诗乐 (from the next
// day on), one game at a time, slid or swiped from one to the other (?game=poemle).
// Changing the day fades the old day out and the new one in, keeping each part's
// height meanwhile so the page does not jump under the reader.
import { site } from '../../config/site'
import { account, canSignIn, setLike, sources as accountSources } from '../parent/account'
import { makeLikeButton, type LikeContext } from '../parent/like'
import { addDays, chainTitle, dayLabel, formName, punctuate, readChainToday, readDayPoems, readPoemleDay, readPoems, schoolDay, type ChainToday, type Poem, type PoemleDay, type PoetryPerson, type Shape } from './poetry'
import { schoolDate, schoolDateTime, schoolTimeZone } from '../school/time'
import { badge } from '../ui/badge'
import { enhanceSegmented, segmented, type SegmentedOption } from '../ui/segmented'
import { markBusy } from '../ui/skeleton'
import { button as uiButton, LOAD_MORE_LOOK, setButtonLabel } from '../ui/button'
import { notice } from '../ui/notice'
import { studentName } from '../ui/student-name'

const sources = () => ({ api: site.api, timeoutMs: site.statusTimeoutMs, fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, init) })

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

const isDate = (s: string | null): s is string => s !== null && /^\d{4}-\d{2}-\d{2}$/.test(s)

/** "11:42", the time of day in Beijing. */
const clock = (iso: string) => new Intl.DateTimeFormat('zh-CN', { timeZone: schoolTimeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso))

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']

/**
 * A line of a poem: its words, and who wrote it (the shared student name), or what goes under a line still to write. One
 * added after the poem's own day (`madeUpOn`) says when, right after the name and number, on a line of its own when
 * there is no room beside them.
 */
export function lineItem(shape: Shape, index: number, text: string, by: PoetryPerson | string, { blank = false, madeUpOn = null as string | null, now = new Date() } = {}): HTMLElement {
  const li = el('li', blank ? 'blank' : undefined)
  const who = el('span', 'by')
  if (typeof by === 'string') who.append(by)
  else who.append(studentName({ name: by.displayName, studentId: by.studentId, anonymous: by.anonymous }))
  if (madeUpOn) who.append(' ', badge(`补写于${schoolDate(new Date(`${madeUpOn}T12:00:00+08:00`), now)}`, { tone: 'outline', size: 'sm', className: 'made-up' }))
  li.append(el('span', 'text', punctuate({ index, text }, shape)), who)
  return li
}

/** One of the ten who guessed 诗乐 in the fewest tries: the place, the name and number, how many tries. */
export function poemleRow(t: PoemleDay['top'][number]): HTMLLIElement {
  const li = el('li')
  li.append(el('span', 'rank', String(t.rank)), studentName({ name: t.student.displayName, studentId: t.student.studentId, anonymous: t.student.anonymous, className: 'who' }), el('span', 'guesses', `猜了 ${t.guesses} 次`))
  return li
}

/** A line not written yet: a box for each of its characters. */
const blankLine = (shape: Shape, index: number, by = '') => lineItem(shape, index, '□'.repeat(shape.lineChars[index - 1] ?? shape.chars ?? 5), by, { blank: true })

/** The day's topic, said once over all its poems. */
function topicLine(p: Pick<Poem, 'topic' | 'chars' | 'form' | 'cipai'>, done: string): HTMLElement {
  const box = el('p', 'topic')
  // A 词's tune is named as one, or it reads as part of the topic (江南 忆江南).
  const form = p.form === 'ci' ? `词牌名：${formName(p)}` : formName(p)
  box.append(el('span', 'label', '这一天的题目'), el('strong', undefined, p.topic), el('span', 'form', form), el('span', 'done', done))
  return box
}

/** How many lines a poem of its form has: a 绝句 four, a 律诗 eight. */
const lineCount = (p: Pick<Shape, 'lineChars'>) => p.lineChars.length

/**
 * A poem's like button (lib/parent/like.ts), under its lines: past the poem's days to be liked (`likeUntil`) it is
 * greyed and says so. A school without likes: none.
 */
export function likeButton(p: Pick<Poem, 'id' | 'likes' | 'liked' | 'likeUntil'>, ctx: LikeContext, now = new Date()): HTMLElement | null {
  if (p.likes === null) return null
  const until = p.likeUntil ? Date.parse(p.likeUntil) : NaN
  const expired = '这首诗的 3 天点赞期已过，不能再点赞或取消赞。已有的赞会保留。'
  const foot = el('div', 'poem-foot')
  foot.append(
    makeLikeButton(
      { likes: p.likes, liked: p.liked },
      {
        ctx,
        set: (on) => setLike(accountSources(), p.id, on),
        closed: !Number.isFinite(until) ? '暂时无法确认这首诗的点赞期限。' : now.getTime() < until ? null : expired,
        refused: (a) => (a.code === 'like_closed' ? { note: expired, closed: true } : null),
      },
    ),
  )
  return foot
}

/** A poem's title in 《》 on top, and a small line under it: its place in the day, when it was finished… */
function poemTitle(p: Parameters<typeof chainTitle>[0], about: (string | null)[]): HTMLElement[] {
  return [el('strong', 'poem-title', chainTitle(p)), el('span', 'poem-meta', about.filter(Boolean).join(' · '))]
}

/** When a poem was finished: the time alone on its own day, the day too when that was a later one. */
const finishedWhen = (p: Pick<Poem, 'date'>, completedAt: string, now: Date) =>
  schoolDay(new Date(completedAt)) === p.date ? clock(completedAt) : schoolDateTime(new Date(completedAt), now)

/**
 * A poem of the day; `n` is its place among the day's finished ones, when known. One not finished has no place: it says
 * so, and shows its lines still to write as blanks.
 */
export function poemCard(p: Poem, n: number | null, ctx: LikeContext = { signedIn: false, canSignIn: false }, now = new Date()): HTMLElement {
  const abandoned = p.status === 'abandoned'
  const card = el('li', abandoned ? 'poem abandoned' : 'poem')
  const head = el('p', 'poem-head')
  const place = abandoned ? '没写完' : n ? `第 ${n} 首` : null
  const when = abandoned ? `停在第 ${p.lines.length} 句，共 ${lineCount(p)} 句` : p.completedAt ? `${finishedWhen(p, p.completedAt, now)} 写完` : null
  head.append(...poemTitle(p, [place, when]))
  const lines = el('ol', 'lines')
  for (const line of p.lines) lines.append(lineItem(p, line.index, line.text, line.student, { madeUpOn: line.madeUpOn, now }))
  if (abandoned) for (let index = p.lines.length + 1; index <= lineCount(p); index++) lines.append(blankLine(p, index))
  card.append(head, lines)
  const like = likeButton(p, ctx, now)
  if (like) card.append(like)
  return card
}

/** Today's poem as far as it is written; the lines still to write as blanks of their length. */
function writingCard(t: ChainToday, ctx: LikeContext): HTMLElement {
  const card = el('div', 'poem writing')
  const head = el('p', 'poem-head')
  const written = t.poem?.lines.length ?? 0
  // No poem yet (the day's first, or the one after a finished poem): nothing is being written, so do not say 第 0 句.
  head.append(...poemTitle(t, written ? ['正在写', `写到第 ${written} 句，共 ${t.lineCount} 句`] : ['还没开头', `共 ${t.lineCount} 句`]))
  const lines = el('ol', 'lines')
  for (let index = 1; index <= t.lineCount; index++) {
    const line = t.poem?.lines.find((l) => l.index === index)
    if (line) lines.append(lineItem(t, index, line.text, line.student))
    else lines.append(blankLine(t, index, index === written + 1 ? '等人来接' : ''))
  }
  card.append(head, lines)
  // The poem being written can be liked as well.
  const like = t.poem ? likeButton(t.poem, ctx) : null
  if (like) card.append(like)
  return card
}

export function mountPoetryPage(): void {
  const root = document.querySelector<HTMLElement>('[data-poetry-page]')
  if (!root) return
  const today = schoolDay(new Date())
  const src = sources()
  const asked = new URL(location.href).searchParams.get('date')
  let date = isDate(asked) && asked <= today ? asked : today
  let reading = 0
  // The order of the day's poems: by time, or by likes (?sort=likes).
  let sort: 'time' | 'likes' = new URL(location.href).searchParams.get('sort') === 'likes' ? 'likes' : 'time'
  const ctx: LikeContext = { signedIn: false, canSignIn: canSignIn(location.hostname) }
  const signedIn = ctx.canSignIn ? account(accountSources()).then((a) => (ctx.signedIn = a.signedIn)) : Promise.resolve(false)

  const label = root.querySelector<HTMLElement>('[data-day-label]')
  const next = root.querySelector<HTMLButtonElement>('[data-step="1"]')
  const week = root.querySelector<HTMLElement>('[data-week]')
  const chain = root.querySelector<HTMLElement>('[data-chain] [data-body]')
  const poemle = root.querySelector<HTMLElement>('[data-poemle] [data-body]')

  // The last seven days, today last, each its weekday over its date. A day before them (?date=, or 前一天) has none
  // chosen.
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6))
  const weekOptions = (): SegmentedOption[] =>
    days.map((d) => {
      const [y, m, day] = d.split('-').map(Number)
      const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, day)).getUTCDay()]
      const words = el('span', 'week-day')
      words.append(el('span', undefined, d === today ? '今天' : `周${weekday}`), el('strong', undefined, `${m}/${day}`))
      return { value: d, label: words, ariaLabel: dayLabel(d, today) }
    })
  const weekRow = segmented({ label: '最近七天', options: weekOptions(), value: days.includes(date) ? date : null, fill: true, tight: true })
  week?.replaceChildren(weekRow)
  const weekSwitch = enhanceSegmented(weekRow, { onChange: (d) => go(d) })

  const still = matchMedia('(prefers-reduced-motion: reduce)')
  const wait = (ms: number) => new Promise((r) => setTimeout(r, still.matches ? 0 : ms))

  // Fills `box` with what `fill` puts in: the old fades out, the new in; its height kept meanwhile so nothing moves.
  // The first time, the page's placeholder stays as it is until the day is read.
  const replace = async (box: HTMLElement | null, mine: number, fill: (into: HTMLElement) => Promise<void>) => {
    if (!box) return
    const first = box.querySelector('.ui-skeleton') !== null
    box.style.minHeight = `${box.offsetHeight}px`
    if (!first) {
      markBusy(box, true)
      box.dataset.fade = 'out'
    }
    const into = el('div')
    await Promise.all([fill(into), first ? null : wait(200)])
    if (mine !== reading) return
    box.replaceChildren(...into.childNodes)
    markBusy(box, false)
    box.style.minHeight = ''
    box.dataset.fade = 'in'
    fit()
  }

  // The games: one shown at a time, the other faded aside; the viewport as tall as the game shown.
  const viewport = root.querySelector<HTMLElement>('[data-viewport]')
  const GAMES = ['chain', 'poemle'] as const
  const gameRow = root.querySelector<HTMLElement>('[data-games-switch]')!
  const panels = GAMES.map((g) => document.getElementById(`part-${g}`))
  let game = new URL(location.href).searchParams.get('game') === 'poemle' ? 1 : 0
  function fit(): void {
    const panel = panels[game]
    if (viewport && panel) viewport.style.height = `${panel.offsetHeight}px`
  }
  // Shows game `i`; the switch is moved to it too, unless it was the switch that chose it.
  const choose = (i: number, animate = true) => {
    game = Math.max(0, Math.min(GAMES.length - 1, i))
    gameSwitch.select(GAMES[game], { silent: true, animate })
    panels.forEach((panel, k) => {
      // A game not shown waits aside on the side of its tab: going right, the old one leaves left and the new comes from the right.
      panel?.style.setProperty('--aside', k < game ? '-2.5rem' : '2.5rem')
      panel?.toggleAttribute('inert', k !== game)
    })
    fit()
    const url = new URL(location.href)
    if (game) url.searchParams.set('game', 'poemle')
    else url.searchParams.delete('game')
    history.replaceState(history.state, '', url)
  }
  const gameSwitch = enhanceSegmented(gameRow, { onChange: (g) => choose(GAMES.indexOf(g as (typeof GAMES)[number])) })
  // A swipe sideways moves to the other game; an upward or downward one scrolls the page as ever.
  let from: { x: number; y: number } | null = null
  viewport?.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse') from = { x: e.clientX, y: e.clientY }
  })
  viewport?.addEventListener('pointerup', (e) => {
    if (!from) return
    const dx = e.clientX - from.x
    const dy = e.clientY - from.y
    from = null
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) choose(game + (dx < 0 ? 1 : -1))
  })
  viewport?.addEventListener('pointercancel', () => (from = null))
  new ResizeObserver(() => fit()).observe(root)

  const show = async () => {
    const mine = ++reading
    if (label) label.textContent = dayLabel(date, today)
    if (next) next.disabled = date >= today
    // A day before the week shown is none of its days.
    if (days.includes(date)) weekSwitch.select(date, { silent: true })
    else if (weekSwitch.value !== null) weekSwitch.setOptions(weekOptions(), null)
    const isToday = date === today
    const day = date

    await Promise.all([
      replace(chain, mine, async (into) => {
        await signedIn
        const how = { sort, signedIn: ctx.signedIn }
        const [page, writing] = await Promise.all([readDayPoems(src, day, 5, how), isToday ? readChainToday(src, ctx.signedIn) : null])
        if (page === 'unreachable') return void into.append(notice('暂时读不到这一天的诗。', { tone: 'error' }))
        const live = writing && writing !== 'unreachable' && writing.date === day ? writing : null
        // How many the day finished (not those it ended on unfinished): today's from what is being written; another
        // day's when all were read.
        const finished = page.poems.filter((p) => p.status === 'completed')
        const unfinished = page.poems.length - finished.length
        const total = live ? live.completedToday : page.more === null ? finished.length : null
        // The topic: today's from what is being written, another day's from its poems.
        const about = live ?? page.poems[0]
        const done = total === null ? `写完 ${finished.length} 首以上` : `写完 ${total} 首`
        if (about) into.append(topicLine(about, unfinished ? `${done}，另有 ${unfinished} 首没写完` : done))
        if (live) into.append(writingCard(live, ctx))
        if (!page.poems.length) {
          into.append(notice(isToday ? '今天还没有写完的诗。' : '这一天没有写完的诗。', { tone: 'empty' }))
          return
        }
        // The day's poems, the latest first (or the most liked), the finished numbered in the order they were finished,
        // whichever order they are shown in.
        const list = el('ol', 'poems')
        const places = new Map<number, number>()
        if (total !== null) {
          const inOrder = [...finished].sort((a, b) => (a.completedAt ?? '').localeCompare(b.completedAt ?? '') || a.id - b.id)
          inOrder.forEach((p, i) => places.set(p.id, total - finished.length + i + 1))
        }
        for (const p of page.poems) list.append(poemCard(p, places.get(p.id) ?? null, ctx))
        into.append(list)
        let before = page.more
        if (before === null) return
        const more = uiButton({ ...LOAD_MORE_LOOK, className: 'more', label: '更早写完的诗' }) as HTMLButtonElement
        more.addEventListener('click', async () => {
          more.disabled = true
          const older = await readPoems(src, day, before, how)
          more.disabled = false
          if (older === 'unreachable') return void setButtonLabel(more, '暂时读不到，再试一次')
          older.poems.forEach((p) => list.append(poemCard(p, null, ctx)))
          before = older.nextBefore
          setButtonLabel(more, '更早写完的诗')
          if (before === null) more.remove()
        })
        into.append(more)
      }),
      replace(poemle, mine, async (into) => {
        if (isToday) return void into.append(notice('今天的诗乐还在猜，答案和排名明天 0 点公开。', { tone: 'info' }))
        const result = await readPoemleDay(src, day)
        if (result === 'unreachable') return void into.append(notice('暂时读不到这一天的诗乐。', { tone: 'error' }))
        if (result === 'none') return void into.append(notice('这一天没有人来猜。', { tone: 'empty' }))
        into.append(el('p', 'answer', result.sentence))
        const source = [result.author, result.title ? `《${result.title}》` : null].filter(Boolean).join(' ')
        if (source) into.append(el('p', 'source', source))
        into.append(el('p', 'tally', `${result.players} 名猜过，${result.solvers} 名猜出`))
        if (!result.top.length) return
        const list = el('ol', 'top')
        list.setAttribute('aria-label', '猜的次数最少的前十名')
        for (const t of result.top) list.append(poemleRow(t))
        into.append(list)
      }),
    ])
  }

  const go = (d: string) => {
    if (d > today || d === date) return
    date = d
    const url = new URL(location.href)
    if (d === today) url.searchParams.delete('date')
    else url.searchParams.set('date', d)
    history.replaceState(history.state, '', url)
    void show()
  }
  // The sort: kept in the address, and the day read again in it.
  const sortRow = root.querySelector<HTMLElement>('[data-sort]')
  if (sortRow) {
    const sortSwitch = enhanceSegmented(sortRow, {
      onChange: (value) => {
        sort = value === 'likes' ? 'likes' : 'time'
        const url = new URL(location.href)
        if (sort === 'likes') url.searchParams.set('sort', 'likes')
        else url.searchParams.delete('sort')
        history.replaceState(history.state, '', url)
        void show()
      },
    })
    sortSwitch.select(sort, { silent: true, animate: false })
  }
  root.querySelector('[data-step="-1"]')?.addEventListener('click', () => go(addDays(date, -1)))
  next?.addEventListener('click', () => go(addDays(date, 1)))
  choose(game, false)
  void show()
}
