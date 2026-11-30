// The poetry club page (/poetry/), one day at a time. The day is in the bar at the
// top and in the address (?date=2026-11-29); everything under it is of that day:
// its chain poems (today also the one being written) and its 诗乐 (from the next
// day on). Changing the day keeps each part's height until the new day is read, so
// the page does not jump under the reader.
import { site } from '../../config/site'
import { addDays, dayLabel, formName, punctuate, readChainToday, readDayPoems, readPoemleDay, readPoems, schoolDay, type ChainToday, type Poem } from './poetry'
import { schoolTimeZone } from '../school/time'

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

function lineItem(index: number, text: string, by: string, blank = false): HTMLElement {
  const li = el('li', blank ? 'blank' : undefined)
  li.append(el('span', 'text', punctuate({ index, text })), el('span', 'by', by))
  return li
}

/** The day's topic, said once over all its poems. */
function topicLine(p: Pick<Poem, 'topic' | 'chars' | 'form'>, done: string): HTMLElement {
  const box = el('p', 'topic')
  box.append(el('span', 'label', '这一天的题目'), el('strong', undefined, p.topic), el('span', 'form', formName(p)), el('span', 'done', done))
  return box
}

/** A finished poem; `n` is its place in the day, when the day's count is known. */
function poemCard(p: Poem, n: number | null): HTMLElement {
  const card = el('li', 'poem')
  const head = el('p', 'poem-head')
  head.append(el('strong', undefined, n ? `第 ${n} 首` : p.topic), el('span', undefined, p.completedAt ? `${clock(p.completedAt)} 写完` : ''))
  const lines = el('ol', 'lines')
  for (const line of p.lines) lines.append(lineItem(line.index, line.text, line.student.displayName))
  card.append(head, lines)
  return card
}

/** Today's poem as far as it is written; the lines still to write as blanks of their length. */
function writingCard(t: ChainToday): HTMLElement {
  const card = el('div', 'poem writing')
  const head = el('p', 'poem-head')
  const written = t.poem?.lines.length ?? 0
  head.append(el('strong', undefined, '正在写'), el('span', undefined, `写到第 ${written} 句，共 ${t.lineCount} 句`))
  const lines = el('ol', 'lines')
  for (let index = 1; index <= t.lineCount; index++) {
    const line = t.poem?.lines.find((l) => l.index === index)
    if (line) lines.append(lineItem(index, line.text, line.student.displayName))
    else lines.append(lineItem(index, '□'.repeat(t.chars), index === written + 1 ? '等人来接' : '', true))
  }
  card.append(head, lines)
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

  const label = root.querySelector<HTMLElement>('[data-day-label]')
  const next = root.querySelector<HTMLButtonElement>('[data-step="1"]')
  const week = root.querySelector<HTMLElement>('[data-week]')
  const chain = root.querySelector<HTMLElement>('[data-chain] [data-body]')
  const poemle = root.querySelector<HTMLElement>('[data-poemle] [data-body]')

  // The last seven days, today last, each a button to its day.
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6))
  week?.replaceChildren(
    ...days.map((d) => {
      const li = el('li')
      const b = el('button')
      b.type = 'button'
      b.dataset.date = d
      const [y, m, day] = d.split('-').map(Number)
      const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, day)).getUTCDay()]
      b.append(el('span', undefined, d === today ? '今天' : `周${weekday}`), el('strong', undefined, `${m}/${day}`))
      b.setAttribute('aria-label', dayLabel(d, today))
      b.addEventListener('click', () => go(d))
      li.append(b)
      return li
    }),
  )

  // Fills `box` with what `fill` puts in, keeping its height meanwhile so nothing below it moves.
  const replace = async (box: HTMLElement | null, mine: number, fill: (into: HTMLElement) => Promise<void>) => {
    if (!box) return
    box.style.minHeight = `${box.offsetHeight}px`
    box.setAttribute('aria-busy', 'true')
    const into = el('div')
    await fill(into)
    if (mine !== reading) return
    box.replaceChildren(...into.childNodes)
    box.removeAttribute('aria-busy')
    box.style.minHeight = ''
  }

  const show = async () => {
    const mine = ++reading
    if (label) label.textContent = dayLabel(date, today)
    if (next) next.disabled = date >= today
    for (const b of week?.querySelectorAll<HTMLButtonElement>('button') ?? []) {
      if (b.dataset.date === date) b.setAttribute('aria-current', 'date')
      else b.removeAttribute('aria-current')
    }
    const isToday = date === today
    const day = date

    await Promise.all([
      replace(chain, mine, async (into) => {
        const [page, writing] = await Promise.all([readDayPoems(src, day), isToday ? readChainToday(src) : null])
        if (page === 'unreachable') return void into.append(el('p', 'quiet', '暂时读不到这一天的诗。'))
        const live = writing && writing !== 'unreachable' && writing.date === day ? writing : null
        // How many the day finished: today's from what is being written; another day's when all were read.
        const total = live ? live.completedToday : page.more === null ? page.poems.length : null
        // The topic: today's from what is being written, another day's from its poems.
        const about = live ?? page.poems[0]
        if (about) into.append(topicLine(about, total === null ? `写完 ${page.poems.length} 首以上` : `写完 ${total} 首`))
        if (live) into.append(writingCard(live))
        if (!page.poems.length) {
          into.append(el('p', 'quiet', isToday ? '今天还没有写完的诗。' : '这一天没有写完的诗。'))
          return
        }
        // The day's poems, the latest first, numbered in the order they were finished.
        const list = el('ol', 'poems')
        page.poems.forEach((p, i) => list.append(poemCard(p, total === null ? null : total - i)))
        into.append(list)
        let before = page.more
        if (before === null) return
        const more = el('button', 'more', '更早写完的诗')
        more.type = 'button'
        more.addEventListener('click', async () => {
          more.disabled = true
          const older = await readPoems(src, day, before)
          more.disabled = false
          if (older === 'unreachable') return void (more.textContent = '暂时读不到，再试一次')
          older.poems.forEach((p) => list.append(poemCard(p, null)))
          before = older.nextBefore
          more.textContent = '更早写完的诗'
          if (before === null) more.remove()
        })
        into.append(more)
      }),
      replace(poemle, mine, async (into) => {
        if (isToday) return void into.append(el('p', 'quiet', '今天的诗乐还在猜，答案和排名明天 0 点公开。'))
        const result = await readPoemleDay(src, day)
        if (result === 'unreachable') return void into.append(el('p', 'quiet', '暂时读不到这一天的诗乐。'))
        if (result === 'none') return void into.append(el('p', 'quiet', '这一天没有人来猜。'))
        into.append(el('p', 'answer', result.sentence))
        const source = [result.author, result.title ? `《${result.title}》` : null].filter(Boolean).join(' ')
        if (source) into.append(el('p', 'source', source))
        into.append(el('p', 'tally', `${result.players} 名猜过，${result.solvers} 名猜出`))
        if (!result.top.length) return
        const list = el('ol', 'top')
        list.setAttribute('aria-label', '猜的次数最少的前十名')
        for (const t of result.top) {
          const li = el('li')
          li.append(el('span', 'rank', String(t.rank)), el('span', 'who', t.student.displayName), el('span', 'guesses', `猜了 ${t.guesses} 次`))
          list.append(li)
        }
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
  root.querySelector('[data-step="-1"]')?.addEventListener('click', () => go(addDays(date, -1)))
  next?.addEventListener('click', () => go(addDays(date, 1)))
  void show()
}
