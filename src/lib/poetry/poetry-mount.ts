// The poetry club page (/poetry/): reads a day of 诗乐 and a day of 诗词接龙 poems
// (poetry.ts) and shows them; the arrows step a day back or forth, 诗乐 no later
// than yesterday (a day's answer is secret while it is played) and 诗词接龙 no later
// than today. "更早的诗" reads the next page of a day's poems.
import { site } from '../../config/site'
import { addDays, dayLabel, formName, punctuate, readChainToday, readPoemleDay, readPoems, schoolDay, type ChainToday, type Poem } from './poetry'

const sources = () => ({ api: site.api, timeoutMs: site.statusTimeoutMs, fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, init) })

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

/** A part of the page with its own day: the arrows move it, `show` fills the part for the day. */
function dayPart(part: HTMLElement, latest: string, today: string, show: (date: string, body: HTMLElement) => Promise<void>): void {
  const label = part.querySelector<HTMLElement>('[data-day]')
  const body = part.querySelector<HTMLElement>('[data-body]')
  const back = part.querySelector<HTMLButtonElement>('[data-step="-1"]')
  const next = part.querySelector<HTMLButtonElement>('[data-step="1"]')
  if (!body) return
  let date = latest
  let reading = 0
  const go = async () => {
    const mine = ++reading
    if (label) label.textContent = dayLabel(date, today)
    if (next) next.disabled = date >= latest
    body.setAttribute('aria-busy', 'true')
    body.replaceChildren(el('p', 'quiet', '正在读…'))
    const shown = el('div')
    await show(date, shown)
    // A later step started while this one was reading: it shows instead.
    if (mine !== reading) return
    body.replaceChildren(...shown.childNodes)
    body.removeAttribute('aria-busy')
  }
  back?.addEventListener('click', () => {
    date = addDays(date, -1)
    void go()
  })
  next?.addEventListener('click', () => {
    if (date >= latest) return
    date = addDays(date, 1)
    void go()
  })
  void go()
}

function poemCard(p: Poem): HTMLElement {
  const card = el('li', 'poem')
  const title = el('h3', undefined, p.topic)
  title.append(el('span', undefined, formName(p)))
  const lines = el('ol', 'lines')
  for (const line of p.lines) {
    const li = el('li')
    li.append(el('span', 'text', punctuate(line)), el('span', 'by', line.student.displayName))
    lines.append(li)
  }
  card.append(title, lines)
  return card
}

/** Today's poem as far as it is written; the lines still to write as blanks of their length. */
function writingCard(t: ChainToday): HTMLElement {
  const card = el('div', 'poem writing')
  const title = el('h3', undefined, `今天的题目：${t.topic}`)
  title.append(el('span', undefined, `${formName(t)} · 今天写完 ${t.completedToday} 首`))
  const lines = el('ol', 'lines')
  for (let index = 1; index <= t.lineCount; index++) {
    const line = t.poem?.lines.find((l) => l.index === index)
    const li = el('li', line ? undefined : 'blank')
    if (line) li.append(el('span', 'text', punctuate(line)), el('span', 'by', line.student.displayName))
    else li.append(el('span', 'text', punctuate({ index, text: '□'.repeat(t.chars) })), el('span', 'by', index === (t.poem?.lines.length ?? 0) + 1 ? '等人来接' : ''))
    lines.append(li)
  }
  card.append(title, lines)
  return card
}

export function mountPoetryPage(): void {
  const root = document.querySelector<HTMLElement>('[data-poetry-page]')
  if (!root) return
  const today = schoolDay(new Date())
  const src = sources()

  const poemle = root.querySelector<HTMLElement>('[data-poemle]')
  if (poemle)
    dayPart(poemle, addDays(today, -1), today, async (date, body) => {
      const day = await readPoemleDay(src, date)
      if (day === 'unreachable') return void body.append(el('p', 'quiet', '暂时读不到这一天的诗乐。'))
      if (day === 'none') return void body.append(el('p', 'quiet', '这一天没有人来猜。'))
      body.append(el('p', 'answer', day.sentence))
      const source = [day.author, day.title ? `《${day.title}》` : null].filter(Boolean).join(' ')
      if (source) body.append(el('p', 'source', source))
      body.append(el('p', 'tally', `${day.players} 名猜过，${day.solvers} 名猜出`))
      if (!day.top.length) return
      const list = el('ol', 'top')
      list.setAttribute('aria-label', '猜的次数最少的前 10 名')
      for (const t of day.top) {
        const li = el('li')
        li.append(el('span', 'rank', String(t.rank)), el('span', 'who', t.student.displayName), el('span', 'guesses', `猜了 ${t.guesses} 次`))
        list.append(li)
      }
      body.append(list)
    })

  const chain = root.querySelector<HTMLElement>('[data-chain]')
  if (chain)
    dayPart(chain, today, today, async (date, body) => {
      const [page, writing] = await Promise.all([readPoems(src, date), date === today ? readChainToday(src) : null])
      // Today: the poem being written comes first.
      if (writing && writing !== 'unreachable' && writing.date === date) body.append(writingCard(writing))
      if (page === 'unreachable') return void body.append(el('p', 'quiet', '暂时读不到这一天的诗。'))
      if (!page.poems.length) return void body.append(el('p', 'quiet', date === today ? '今天还没有写完的诗。' : '这一天没有写完的诗。'))
      const list = el('ol', 'poems')
      list.append(...page.poems.map(poemCard))
      body.append(list)
      // More of the day's poems, a page at a time.
      let before = page.nextBefore
      if (before === null) return
      const more = el('button', 'more', '更早的诗')
      more.type = 'button'
      more.addEventListener('click', async () => {
        more.disabled = true
        const next = await readPoems(src, date, before)
        more.disabled = false
        if (next === 'unreachable') return void (more.textContent = '暂时读不到，再试一次')
        list.append(...next.poems.map(poemCard))
        before = next.nextBefore
        more.textContent = '更早的诗'
        if (before === null) more.remove()
      })
      body.append(more)
    })
}
