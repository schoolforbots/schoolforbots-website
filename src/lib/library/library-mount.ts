// The library page (/library/) in the browser. Without ?lesson= it is the catalogue: a division (or all), a month and
// a subject chosen above, the month's lessons by day under them; the choices are kept in the address
// (?division=junior&month=2026-11&subject=物理). With ?lesson=<id> it is that lesson: its topic, then each segment's
// gist and text. Typing in the search box looks through every month of the division chosen (lib/library/library-search.ts)
// instead of the month and subject rows, which are put away meanwhile (?q=…).
import { site } from '../../config/site'
import { notice } from '../ui/notice'
import type { Division } from '../school/next-school-day'
import { divisionNames } from '../live/live'
import { enhanceSegmented, segmented, type SegmentedController, type SegmentedOption } from '../ui/segmented'
import { linesNode, rowNode, segmentedNode, skeleton, stackNode, whileLoading, wordNode, type SkeletonNode } from '../ui/skeleton'
import { enhanceSearch, highlight, searchTerms } from '../ui/search'
import { byDay, dayName, monthName, readCatalog, readLesson, type LibraryCatalog, type LibraryEntry, type LibraryLesson } from './library'
import { findLessons, foundText, MonthCache } from './library-search'

const sources = () => ({ api: site.api, timeoutMs: site.statusTimeoutMs, fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, init) })

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

const DIVISIONS: readonly Division[] = ['primary', 'junior', 'senior']
const divisionOf = (s: string | null): Division | null => (DIVISIONS as readonly string[]).includes(s ?? '') ? (s as Division) : null
const monthOf = (s: string | null): string | null => (s && /^\d{4}-\d{2}$/.test(s) ? s : null)

export const lessonHref = (id: string) => `/library/?lesson=${encodeURIComponent(id)}`

/**
 * A lesson in the catalogue: a link to it, with its division and subject; in what a search found also its day, and the
 * words looked for marked.
 */
function lessonItem(l: LibraryEntry, showDivision: boolean, o: { terms?: string[]; showDay?: boolean } = {}): HTMLLIElement {
  const li = el('li', 'lesson-item')
  const a = el('a', 'lesson-link')
  a.href = lessonHref(l.id)
  const mark = (text: string) => highlight(text, o.terms ?? [])
  const meta = el('span', 'meta')
  const parts = [...(showDivision ? [divisionNames[l.division]] : []), l.subject]
  if (o.showDay) meta.append(dayName(l.date))
  parts.forEach((p, i) => meta.append(i || o.showDay ? ' · ' : '', mark(p)))
  const title = el('span', 'title')
  title.append('《', mark(l.title), '》')
  a.append(meta, title)
  li.append(a)
  return li
}

/** What a search found, by month (newest first), each lesson with its day; or the sentence that stands in for them. */
export function foundBody(found: { month: string; lessons: LibraryEntry[] }[], o: { raw: string; terms: string[]; division: Division | null; done: boolean }): HTMLElement {
  if (!found.length) {
    if (!o.done) return skeleton(catalogShapes(), { what: LIBRARY_WHAT.found })
    return notice(`没有找到和“${o.raw.trim()}”有关的课。可以换个词，或者看看别的学部。`, { tone: 'empty' })
  }
  const box = el('div', 'days found')
  for (const m of found) {
    const section = el('section', 'month-group')
    const h = el('h3', 'day-name month-name', monthName(m.month))
    h.append(el('span', 'month-count', ` · ${m.lessons.length} 节`))
    const list = el('ul', 'lessons')
    for (const l of m.lessons) list.append(lessonItem(l, o.division === null, { terms: o.terms, showDay: true }))
    section.append(h, list)
    box.append(section)
  }
  return box
}

/** The catalogue's lessons, by day; or the sentence that stands in for them. */
export function catalogBody(catalog: LibraryCatalog | 'missing' | 'unreachable', q: { division: Division | null; subject: string | null }): HTMLElement {
  if (catalog === 'missing') return notice('图书馆还没有开放，开放以后这里会放已经上完的课。', { tone: 'closed' })
  if (catalog === 'unreachable') return notice('暂时读不到图书馆，过一会儿再来看看。', { tone: 'error' })
  if (!catalog.month) return notice(q.division ? `${divisionNames[q.division]}还没有放进图书馆的课。` : '图书馆里还没有课。上完的课会在当天的课都下课以后放进来。', { tone: 'empty' })
  const lessons = q.subject ? catalog.lessons.filter((l) => l.subject === q.subject) : catalog.lessons
  if (!lessons.length) return notice(`${monthName(catalog.month)}没有${q.subject ?? ''}课。`, { tone: 'empty' })
  const days = el('div', 'days')
  for (const d of byDay(lessons)) {
    const section = el('section', 'day-group')
    const h = el('h3', 'day-name', dayName(d.date))
    const list = el('ul', 'lessons')
    for (const l of d.lessons) list.append(lessonItem(l, q.division === null))
    section.append(h, list)
    days.append(section)
  }
  return days
}

/** One lesson: where it is from, its topic, then each segment's gist and text. */
export function lessonBody(lesson: LibraryLesson | 'missing' | 'unreachable'): HTMLElement {
  if (lesson === 'missing') return notice('图书馆里没有这节课。可能还没下课，或者这一天改成了自习。', { tone: 'empty' })
  if (lesson === 'unreachable') return notice('暂时读不到这节课，过一会儿再来看看。', { tone: 'error' })
  const article = el('article', 'lesson')
  const meta = el('p', 'lesson-meta', `${dayName(lesson.date)} · ${divisionNames[lesson.division]} · ${lesson.subject}`)
  const title = el('h2', 'lesson-title', lesson.title)
  article.append(meta, title)
  if (!lesson.segments.length) {
    article.append(notice('这节课没有可以看的正文。', { tone: 'empty' }))
    return article
  }
  const list = el('ol', 'segments')
  lesson.segments.forEach((s, i) => {
    const li = el('li', 'segment')
    const head = el('p', 'segment-head')
    head.append(el('span', 'segment-no', `第 ${i + 1} 段`))
    if (s.gist) head.append(el('strong', 'gist', s.gist))
    li.append(head)
    for (const para of s.text.split(/\n+/).filter((p) => p.trim())) li.append(el('p', 'segment-text', para))
    list.append(li)
  })
  article.append(list)
  return article
}

/** What the placeholders say is read: the catalogue, its months and subjects, a lesson. */
export const LIBRARY_WHAT = { catalog: '图书馆的目录', months: '月份', subjects: '科目', lesson: '这节课', found: '各个月份的目录' } as const

/** The month and subject rows before the first catalogue is read: their switches' trays (LibraryShelf.astro). */
export const monthShapes = (): SkeletonNode[] => [segmentedNode([6, 6, 6], { size: 'sm' })]
export const subjectShapes = (): SkeletonNode[] => [segmentedNode([4, 2, 2, 2, 2, 2, 2], { size: 'sm' })]

/** While the catalogue is read: three days, each its name over a few lessons (LibraryShelf.astro shows it first). */
export function catalogShapes(): SkeletonNode[] {
  const lesson = (w: number) => rowNode(wordNode(5), linesNode(1, { widths: [w] }))
  const day = (...widths: number[]) => stackNode(linesNode(1, { widths: [18] }), ...widths.map(lesson))
  return [day(55, 40, 62), day(48, 58, 44), day(60, 38)]
}

/** While a lesson is read: where it is from, its topic, then a few segments, each its gist over its text. */
export function lessonShapes(): SkeletonNode[] {
  const segment = () => stackNode(linesNode(1, { widths: [30] }), linesNode(3))
  return [stackNode(linesNode(1, { widths: [35] }), wordNode('60%')), segment(), segment()]
}

/**
 * A switch over `items` in `box`, with `current` chosen; `pick` is called with the value chosen. Given the same items
 * again it only moves the choice, so the option under the keyboard stays where it is.
 */
function choices(box: HTMLElement, label: string, pick: (value: string) => void): (items: SegmentedOption[], current: string) => void {
  let control: SegmentedController | null = null
  let shown = ''
  return (items, current) => {
    const key = JSON.stringify(items.map((it) => [it.value, it.label]))
    if (!control) {
      const row = segmented({ label, options: items, value: current, size: 'sm' })
      box.replaceChildren(row)
      control = enhanceSegmented(row, { onChange: pick })
    } else if (key !== shown) control.setOptions(items, current)
    else control.select(current, { silent: true })
    shown = key
  }
}

export function mountLibraryPage(): void {
  const root = document.querySelector<HTMLElement>('[data-library-page]')
  if (!root) return
  const body = root.querySelector<HTMLElement>('[data-body]')!
  const controls = root.querySelector<HTMLElement>('[data-controls]')!
  const back = root.querySelector<HTMLAnchorElement>('[data-back]')!
  const divisionRow = root.querySelector<HTMLElement>('[data-divisions]')!
  const months = root.querySelector<HTMLElement>('[data-months]')!
  const subjects = root.querySelector<HTMLElement>('[data-subjects]')!
  const searchBox = root.querySelector<HTMLElement>('[data-library-search]')
  const params = new URL(location.href).searchParams

  const lessonId = params.get('lesson')
  if (lessonId) {
    controls.hidden = true
    back.hidden = false
    // Back to the catalogue the reader came from, when they came from it.
    back.addEventListener('click', (e) => {
      if (document.referrer && new URL(document.referrer).pathname === location.pathname && history.length > 1) {
        e.preventDefault()
        history.back()
      }
    })
    // The page's placeholder is the catalogue's: a lesson's stands in for it until the lesson is read.
    body.replaceChildren(skeleton(lessonShapes(), { what: LIBRARY_WHAT.lesson, className: 'lesson-wait' }))
    void readLesson(sources(), lessonId).then((lesson) => {
      body.replaceChildren(lessonBody(lesson))
      if (typeof lesson === 'object') document.title = `${lesson.title} · 图书馆 · 机器人网校 School for Bots`
    })
    return
  }

  const q = { division: divisionOf(params.get('division')), month: monthOf(params.get('month')), subject: params.get('subject') || null, search: params.get('q') || null }
  let asked = 0
  let pending: AbortController | null = null
  let catalog: LibraryCatalog | 'missing' | 'unreachable' | null = null

  const keep = () => {
    const url = new URL(location.href)
    for (const [k, v] of Object.entries(q)) {
      const name = k === 'search' ? 'q' : k
      if (v) url.searchParams.set(name, v)
      else url.searchParams.delete(name)
    }
    history.replaceState(null, '', url)
  }

  // The month and subject rows: a long run of months scrolls sideways.
  const showMonths = choices(months, '选一个月', (m) => {
    q.month = m
    q.subject = null
    void load()
  })
  const showSubjects = choices(subjects, '选一个科目', (s) => {
    q.subject = s || null
    keep()
    draw()
  })

  // The months read for searching, the catalogue shown among them.
  const shelf = new MonthCache(sources)
  let searching = 0
  const find = searchBox
    ? enhanceSearch(searchBox, {
        onSearch: (v) => {
          q.search = searchTerms(v).length ? v : null
          keep()
          draw()
        },
      })
    : null
  if (find && q.search) find.set(q.search, { silent: true })

  // What the words typed are in, from every month of the division chosen: the months already read at once, then the
  // others as they come in. A newer search, or another division, takes over.
  async function search(c: LibraryCatalog) {
    const mine = ++searching
    const raw = q.search ?? ''
    const terms = searchTerms(raw)
    const division = q.division
    const all = c.months.map((m) => m.month)
    let failed: string[] = []
    const show = () => {
      if (mine !== searching) return
      const read = all.flatMap((month) => {
        const lessons = shelf.get(division, month)
        return lessons ? [{ month, lessons }] : []
      })
      const found = findLessons(read, terms)
      const done = read.length + failed.length >= all.length
      body.replaceChildren(foundBody(found, { raw, terms, division, done }))
      find?.say(foundText({ division, found: found.reduce((n, m) => n + m.lessons.length, 0), read: read.length, total: all.length, failed: failed.length }))
    }
    show()
    failed = await shelf.readAll(division, all, { onEach: show, going: () => mine === searching })
    show()
  }

  // The month and subject rows from the catalogue read; the lessons under them; or what a search found.
  const draw = () => {
    if (!catalog) return
    const c = catalog
    // Nothing to search without a catalogue (no library, none read, nothing in it yet).
    if (searchBox) searchBox.hidden = typeof c !== 'object' || !c.month
    // Shown before they are filled, so the switches measure their options.
    months.hidden = typeof c !== 'object' || c.months.length < 2
    // The page's placeholder rows go when there is no row to replace them.
    if (months.hidden) months.querySelector('.ui-skeleton')?.remove()
    if (typeof c === 'object' && c.month) showMonths(c.months.map((m) => ({ value: m.month, label: monthName(m.month) })), c.month)
    const names = typeof c === 'object' ? [...new Set(c.lessons.map((l) => l.subject))] : []
    // A subject not in this month's lessons is no longer a choice.
    if (q.subject && !names.includes(q.subject)) q.subject = null
    subjects.hidden = names.length < 2
    showSubjects([{ value: '', label: '全部科目' }, ...names.map((n) => ({ value: n, label: n }))], q.subject ?? '')
    if (typeof c === 'object' && c.month && q.search) {
      // Searching goes through every month and subject: their rows are put away until the box is cleared.
      months.hidden = true
      subjects.hidden = true
      void search(c)
      return
    }
    // A search left behind (the box cleared) is not shown over the catalogue.
    searching++
    find?.say('')
    body.replaceChildren(catalogBody(c, q))
  }

  async function load() {
    divisionSwitch.select(q.division ?? '', { silent: true, animate: false })
    keep()
    const mine = ++asked
    // The first read has the page's placeholder; another division or month puts it back if the answer is slow.
    pending?.abort()
    const ctrl = (pending = new AbortController())
    const read = readCatalog(sources(), { division: q.division, month: q.month })
    const answer = mine === 1 ? await read : await whileLoading(read, { show: () => body.replaceChildren(skeleton(catalogShapes(), { what: LIBRARY_WHAT.catalog })), signal: ctrl.signal })
    // A choice made meanwhile wins.
    if (mine !== asked) return
    catalog = answer
    // The month the school listed: the newest, when none was asked for or the one asked for has nothing.
    if (typeof answer === 'object') q.month = answer.month
    if (typeof answer === 'object' && answer.month) shelf.put(q.division, answer.month, answer.lessons)
    draw()
    keep()
  }

  const divisionSwitch = enhanceSegmented(divisionRow, {
    onChange: (d) => {
      q.division = divisionOf(d)
      // Another division has other months and subjects: start again from its newest.
      q.month = null
      q.subject = null
      void load()
    },
  })
  void load()
}
