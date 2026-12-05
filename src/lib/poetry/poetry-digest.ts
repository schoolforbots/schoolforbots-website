// The poetry club on the live campus page's 社团 tab: what is going on today, in brief, read from the club's public
// answers (poetry.ts) once a minute while the page is open. Today's topic and how many poems it has had; the poem being
// written, line by line with who wrote each; yesterday's 诗乐 and its first three. The whole of it is on /poetry/.
import { site } from '../../config/site'
import { makeCard } from '../ui/card'
import { notice } from '../ui/notice'
import { addDays, chainTitle, formName, punctuate, readChainToday, readPoemleDay, schoolDay, type ChainToday, type PoemleDay } from './poetry'

const EVERY_MS = 60_000

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

/** Today's topic, and the poem being written: its lines and who wrote them, the rest as blanks. */
export function todayBlock(t: ChainToday): HTMLElement {
  const box = makeCard(el('div', 'poetry-today'), { nested: true, pad: 'sm' })
  const head = el('p', 'poetry-topic')
  head.append(el('span', 'label', '今天的题目'), el('strong', undefined, chainTitle(t)))
  // A 词's tune is in its title already (《忆江南·江南》); a poem's form is said beside it.
  if (t.form !== 'ci') head.append(el('span', 'form', formName(t)))
  head.append(el('span', 'done', `今天写完 ${t.completedToday} 首`))
  box.append(head)
  if (!t.poem) {
    box.append(notice('下一句会开一首新的。', { tone: 'empty' }))
    return box
  }
  const written = t.poem.lines.length
  box.append(el('p', 'poetry-writing', `正在写 · 写到第 ${written} 句，共 ${t.lineCount} 句`))
  const lines = el('ol', 'poetry-lines')
  for (let index = 1; index <= t.lineCount; index++) {
    const line = t.poem.lines.find((l) => l.index === index)
    const li = el('li', line ? undefined : 'blank')
    const text = line ? line.text : '□'.repeat(t.lineChars[index - 1] ?? t.chars ?? 5)
    li.append(el('span', 'text', punctuate({ index, text }, t)), el('span', 'by', line ? line.student.displayName : index === written + 1 ? '等人来接' : ''))
    lines.append(li)
  }
  box.append(lines)
  return box
}

/** Yesterday's 诗乐: the line, where it is from, how many guessed it, and the first three. */
export function poemleBlock(day: PoemleDay | 'none' | 'unreachable'): HTMLElement {
  const box = makeCard(el('div', 'poetry-poemle'), { nested: true, pad: 'sm' })
  box.append(el('p', 'label', '昨天的诗乐'))
  if (day === 'unreachable' || day === 'none') {
    box.append(notice(day === 'none' ? '昨天没有人来猜。' : '暂时读不到。', { tone: day === 'none' ? 'empty' : 'error' }))
    return box
  }
  box.append(el('p', 'answer', day.sentence))
  const source = [day.author, day.title ? `《${day.title}》` : null].filter(Boolean).join(' ')
  box.append(el('p', 'quiet', [source, `${day.players} 名猜过，${day.solvers} 名猜出`].filter(Boolean).join(' · ')))
  if (day.top.length) {
    const top = el('ol', 'poetry-top')
    top.setAttribute('aria-label', '猜的次数最少的前三名')
    for (const t of day.top.slice(0, 3)) {
      const li = el('li')
      li.append(el('span', 'rank', String(t.rank)), el('span', 'who', t.student.displayName), el('span', 'guesses', `猜了 ${t.guesses} 次`))
      top.append(li)
    }
    box.append(top)
  }
  return box
}

export function mountPoetryDigest(): void {
  const box = document.querySelector<HTMLElement>('[data-live-poetry]')
  if (!box) return
  const src = { api: site.api, timeoutMs: site.statusTimeoutMs, fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, init) }
  let timer: number | undefined
  const read = async () => {
    window.clearTimeout(timer)
    const today = schoolDay(new Date())
    const [chain, poemle] = await Promise.all([readChainToday(src), readPoemleDay(src, addDays(today, -1))])
    const parts: Node[] = [chain === 'unreachable' ? notice('暂时读不到古诗词社今天的情况。', { tone: 'error' }) : todayBlock(chain), poemleBlock(poemle)]
    box.replaceChildren(...parts)
    timer = window.setTimeout(() => void (document.hidden ? undefined : read()), EVERY_MS)
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void read()
  })
  void read()
}
