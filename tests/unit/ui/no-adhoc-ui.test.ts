import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

/*
 * The site has one of each of these, in components/ui/ (for pages) and lib/ui/ (for what scripts make): a switch
 * between options (Segmented), a loading placeholder (Skeleton), a button (Button), a card (Card), a sentence standing
 * in for content (Notice), a badge (Badge), a tooltip (Tooltip), a menu of links (Menu), a grid of cards (Bento) and a medal (Medal). Outside those, this test
 * finds ones made by hand, so a new one is not added:
 *
 * - a switch: `aria-pressed`, a tab list or radio group by role (`role="tab"`, `tablist`, `radio`, `radiogroup`,
 *   also as a selector or set from code), a native radio input, or the old `sfb-segmented` class;
 * - a loading line: words such as 正在读 / 正在查 / 加载中, or `aria-busy` set by hand;
 * - a button: a `<button>` written out or made in code;
 * - a card: the classes cards had before (`sfb-card`, `lift`);
 * - a notice: a p, li or div made with one of the classes such sentences had before (quiet, empty, state, …);
 * - a badge: a CSS rule with a pill's radius, a font size and a ground;
 * - a tooltip: `role="tooltip"` written out, or a CSS rule for a card the pointer passes through, with a ground and a
 *   shadow;
 * - a menu of links: `role="menu"` or `menuitem` written out or set from code, or a button saying it opens a menu
 *   (`aria-haspopup="menu"`).
 *
 * The ones there were before the components are listed below, file by file, with how many each has. A file not listed,
 * or with more than listed, fails; so does one with fewer (then lower its number, or take it off the list).
 */

const ROOT = fileURLToPath(new URL('../../../src/', import.meta.url))
// The components' own files, and the page that shows them (only under astro dev).
const OWN = ['components/ui/', 'lib/ui/', 'pages/dev/']
const SCANNED = /\.(astro|ts|mjs|js|css)$/

const SWITCH = [
  /aria-pressed/g,
  // role="tab" in HTML, [role='tab'] in a selector; not tabpanel.
  /\brole=["']?(?:tab|tablist|radio|radiogroup)\b/g,
  /setAttribute\(\s*["']role["']\s*,\s*["'](?:tab|tablist|radio|radiogroup)["']/g,
  /\brole:\s*["'](?:tab|tablist|radio|radiogroup)["']/g,
  /type=["']radio["']/g,
  /\.type\s*=\s*["']radio["']/g,
  // The class, not the tokens named after it (--sfb-segmented-…).
  /\bsfb-segmented(?![\w-])/g,
]

// The shared switch itself, used in a page: its `role="tab"` is the component's, not a hand-made tab list.
const SHARED_TAGS = /<(?:Segmented|Skeleton|Button)\b(?:=>|[^>])*>/g

// A button made by hand: a <button> in HTML, or one made in code.
const BUTTON = [/<button\b/g, /createElement\(\s*["']button["']/g, /\bel\(\s*["']button["']/g]

const LOADING = [/正在(?:读|查|看|加载|载入|获取|取)/g, /(?:加载|载入|读取)中/g, /连接中/g, /aria-busy|ariaBusy/g]

// The classes cards had before the shared one: the shadow (`sfb-card`) and the rise of a card that is a link (`lift`).
const OLD_CARD = [/\bsfb-card(?![\w-])/g, /\.lift\b/g, /["'\s]lift["'\s]/g]

// A sentence standing in for content, made by hand with one of the classes such sentences had before the shared notice.
const OLD_NOTICE = [
  /\bel\(\s*["'](?:p|li|div)["']\s*,\s*["'](?:quiet|empty|state|unreachable|message)["']/g,
  /<(?:p|li|div)\s+class="(?:quiet|empty|state|unreachable|message)"/g,
]

type Counts = Record<string, number>

/** How many CSS rules in each file of src/ (the components' own left out) have every one of these declarations. */
function scanRules(declarations: RegExp[]): Counts {
  const out: Counts = {}
  for (const file of readdirSync(ROOT, { recursive: true, encoding: 'utf8' }) as string[]) {
    const rel = relative(ROOT, join(ROOT, file)).split('\\').join('/')
    if (!/\.(astro|css)$/.test(rel) || OWN.some((d) => rel.startsWith(d))) continue
    const text = readFileSync(join(ROOT, rel), 'utf8')
    const n = [...text.matchAll(/\{([^{}]*)\}/g)].filter((m) => declarations.every((d) => d.test(m[1]))).length
    if (n) out[rel] = n
  }
  return out
}

// A tooltip made by hand: the role written outside the shared one, or a card floating over the page that the pointer
// passes through (pointer-events: none) with a ground and a shadow.
const TOOLTIP_ROLE = [/\brole=["']tooltip["']/g, /\brole:\s*["']tooltip["']/g, /setAttribute\(\s*["']role["']\s*,\s*["']tooltip["']/g]
const FLOATING = [/pointer-events:\s*none/, /\bbox-shadow:/, /\bbackground(?:-color)?:/]

// A menu made by hand: its roles or its button's mark, in HTML, a selector or code.
const MENU = [
  /\brole=["']?(?:menu|menuitem|menubar)\b/g,
  /setAttribute\(\s*["']role["']\s*,\s*["'](?:menu|menuitem|menubar)["']/g,
  /\brole:\s*["'](?:menu|menuitem|menubar)["']/g,
  /aria-haspopup=["']?menu\b/g,
  /setAttribute\(\s*["']aria-haspopup["']\s*,\s*["'](?:menu|true)["']/g,
]

// A badge made by hand: words (a font size) on a ground (a background) in a pill.
const PILL = [/border-radius:\s*(?:999px|var\(--sfb-radius-pill\))/, /\bfont-size:/, /\bbackground(?:-color)?:/]

/** How many times the patterns occur in each file of src/, the components' own files left out. */
function scan(patterns: RegExp[]): Counts {
  const out: Counts = {}
  for (const file of readdirSync(ROOT, { recursive: true, encoding: 'utf8' }) as string[]) {
    const rel = relative(ROOT, join(ROOT, file)).split('\\').join('/')
    if (!SCANNED.test(rel) || OWN.some((d) => rel.startsWith(d))) continue
    const text = readFileSync(join(ROOT, rel), 'utf8').replace(SHARED_TAGS, '')
    const n = patterns.reduce((sum, re) => sum + (text.match(re)?.length ?? 0), 0)
    if (n) out[rel] = n
  }
  return out
}

/* Marks that are not a switch between options, and so stay. */
const SWITCHES_ALLOWED: Counts = {
  // A parent's like button, under a poem or a picture (2 in its styles, 1 where it is made): a single on-off button,
  // which aria-pressed is right for, not a switch between options. These stay.
  'styles/like.css': 2,
  'lib/parent/like.ts': 1,
}

/* Buttons that are not the shared one, and why. */
const BUTTONS_ALLOWED: Counts = {
  // The title bars of the map's two floating panels: the whole bar folds its panel, a heading more than a button.
  'components/live/LiveCampus.astro': 2,
  // Starlight's docs menu button, placed and hidden on wide screens by Starlight's own layered rules, which the shared
  // button's display would outweigh; styles/starlight.css gives it the bar's other buttons' look.
  'components/starlight/MobileMenuToggle.astro': 1,
  // Drawn on the map, not controls beside it: a place's label, a "+N" over a crowd, a student's avatar.
  'lib/live/map.ts': 3,
  // A whole row of the dorm's list, opening a student's details.
  'lib/live/people.ts': 1,
}

/* Every loading state uses the shared placeholder now: none made by hand is allowed. */
const LOADING_ALLOWED: Counts = {}

function compare(found: Counts, allowed: Counts, what: string, use: string): string[] {
  const problems: string[] = []
  for (const [file, n] of Object.entries(found)) {
    const ok = allowed[file] ?? 0
    if (n > ok) problems.push(`${file}: ${n} ${what}, ${ok} allowed. Use ${use} instead.`)
  }
  for (const [file, ok] of Object.entries(allowed)) {
    const n = found[file] ?? 0
    if (n < ok) problems.push(`${file}: ${n} ${what} now, ${ok} listed. Lower the number in this test${n ? '' : ', or take the file off the list'}.`)
  }
  return problems
}

/*
 * A student's number written by hand: zero-padded to 4 (`padStart(4`), a '#' put before a number or an id, or one of
 * the old helpers and number-badge classes. Only lib/ui/student-name.ts writes one (formatStudentNumber(), and
 * studentName() for a name with its number); everywhere else uses those.
 */
const STUDENT_NUMBER = [
  /padStart\(\s*4\b/g,
  /["'`]#["'`]\s*\+\s*(?:String\(|[\w.]*(?:[iI]d|[nN]umber)\b)/g,
  /`#\$\{\s*[\w.!?]*(?:studentId|[nN]umber)\b(?!\()/g,
  /\b(?:studentNumber|playerNumber|numberBadge)\b/g,
  /\b(?:rp|pg)-number\b/g,
  /className:\s*["']number["']/g,
]

/** How many times the patterns occur in each file of src/, the student name's own file left out. */
function scanAll(patterns: RegExp[], own: string[]): Counts {
  const out: Counts = {}
  for (const file of readdirSync(ROOT, { recursive: true, encoding: 'utf8' }) as string[]) {
    const rel = relative(ROOT, join(ROOT, file)).split('\\').join('/')
    if (!SCANNED.test(rel) || own.includes(rel)) continue
    const text = readFileSync(join(ROOT, rel), 'utf8')
    const n = patterns.reduce((sum, re) => sum + (text.match(re)?.length ?? 0), 0)
    if (n) out[rel] = n
  }
  return out
}

describe('student numbers', () => {
  it('are written only by the shared student name', () => {
    // None is allowed: every file uses lib/ui/student-name.ts.
    expect(compare(scanAll(STUDENT_NUMBER, ['lib/ui/student-name.ts']), {}, 'hand-written student numbers', 'lib/ui/student-name.ts (formatStudentNumber, studentName) or components/ui/StudentName.astro')).toEqual([])
  })

  it('the patterns find what they are meant to, and leave the rest', () => {
    const count = (s: string) => STUDENT_NUMBER.reduce((n, re) => n + (s.match(re)?.length ?? 0), 0)
    expect(count("`#${String(id).padStart(4, '0')}`")).toBe(1)
    expect(count("'#' + String(p.studentId)")).toBe(1)
    expect(count("'#' + studentId")).toBe(1)
    expect(count('`#${p.studentId}`')).toBe(1)
    expect(count("badge(n, { tone: 'quiet', size: 'sm', className: 'pg-number' })")).toBe(1)
    expect(count("import { studentNumber } from '../live/live'")).toBe(1)
    // Not a student's number: a colour, an address in the page.
    expect(count("'#' +\n    [r, g, b]")).toBe(0)
    expect(count('`#${articleId(n)}`')).toBe(0)
    expect(count('`#${view.division}`')).toBe(0)
    expect(count("c.toString(16).padStart(2, '0')")).toBe(0)
  })
})

describe('no hand-made switches or loading lines', () => {
  it('switches between options use the shared one', () => {
    expect(compare(scan(SWITCH), SWITCHES_ALLOWED, 'hand-made switch marks', 'components/ui/Segmented.astro or lib/ui/segmented.ts')).toEqual([])
  })

  it('buttons use the shared one', () => {
    expect(compare(scan(BUTTON), BUTTONS_ALLOWED, 'hand-made buttons', 'components/ui/Button.astro or lib/ui/button.ts')).toEqual([])
  })

  it('cards use the shared one, not the classes cards had before', () => {
    expect(compare(scan(OLD_CARD), {}, 'old card classes', 'components/ui/Card.astro or lib/ui/card.ts')).toEqual([])
  })

  it('empty, closed and failed states use the shared notice', () => {
    expect(compare(scan(OLD_NOTICE), {}, 'hand-made notices', 'components/ui/Notice.astro or lib/ui/notice.ts')).toEqual([])
  })

  it('badges use the shared one', () => {
    const allowed: Counts = {
      // The school's status above the homepage title: its own component, an icon, the words and a link in one line.
      'components/StatusStrip.astro': 1,
      // 校园实况 over the darkened campus picture: white on the picture, in neither theme's colours.
      'components/home/LivePreview.astro': 1,
      // Over the map: the note that comes and goes at its foot, and a "+N" drawn among the avatars.
      'components/live/LiveCampus.astro': 2,
    }
    expect(compare(scanRules(PILL), allowed, 'hand-made badges', 'components/ui/Badge.astro or lib/ui/badge.ts')).toEqual([])
  })

  it('tooltips use the shared one', () => {
    // The glossary's terms in the docs are built as HTML trees at build time, where no component runs: the same
    // attributes as tooltipAttrs(), with its class.
    expect(compare(scan(TOOLTIP_ROLE), { 'lib/glossary/hast-terms.mjs': 1 }, 'hand-made tooltip roles', 'components/ui/Tooltip.astro or lib/ui/tooltip.ts')).toEqual([])
    // Drawn on the map, not tooltips: the note at its foot, a student's card beside the avatar, the room's title, a
    // tossed card in a game.
    expect(compare(scanRules(FLOATING), { 'components/live/LiveCampus.astro': 4 }, 'hand-made floating cards', 'components/ui/Tooltip.astro or lib/ui/tooltip.ts')).toEqual([])
  })

  it('menus of links use the shared one', () => {
    // On the map: the club centre's label opens the choice of its clubs, drawn on the map, not a menu of links.
    expect(compare(scan(MENU), { 'lib/live/map.ts': 1 }, 'hand-made menu marks', 'components/ui/Menu.astro or lib/ui/menu.ts')).toEqual([])
  })

  it('loading states use the shared placeholder', () => {
    expect(compare(scan(LOADING), LOADING_ALLOWED, 'hand-made loading marks', 'components/ui/Skeleton.astro or lib/ui/skeleton.ts')).toEqual([])
  })

  it('the patterns find what they are meant to, and leave the rest', () => {
    const count = (patterns: RegExp[], s: string) => patterns.reduce((n, re) => n + (s.match(re)?.length ?? 0), 0)
    expect(count(SWITCH, `<button aria-pressed="true">`)).toBe(1)
    expect(count(SWITCH, `<div role="tablist"><button role="tab">`)).toBe(2)
    expect(count(SWITCH, `b.setAttribute('role', 'radio')`)).toBe(1)
    expect(count(SWITCH, `querySelectorAll('[role="tab"]')`)).toBe(1)
    expect(count(SWITCH, `<input type="radio">`)).toBe(1)
    expect(count(SWITCH, `<Segmented label="玩法" options={games.map((g) => g)} role="tab" fill />`.replace(SHARED_TAGS, ''))).toBe(0)
    expect(count(SWITCH, `<Segmented label="x" options={o} /><div role="tablist">`.replace(SHARED_TAGS, ''))).toBe(1)
    expect(count(SWITCH, `<section role="tabpanel">`)).toBe(0)
    expect(count(SWITCH, `<ul role="listbox"><li role="option" aria-selected="true">`)).toBe(0)
    expect(count(BUTTON, `<button type="button" class="step">`)).toBe(1)
    expect(count(BUTTON, `const b = el('button', 'like')`)).toBe(1)
    expect(count(BUTTON, `document.createElement("button")`)).toBe(1)
    expect(count(BUTTON, `<Button variant="quiet" data-step="1" />`.replace(SHARED_TAGS, ''))).toBe(0)
    expect(count(BUTTON, `// the like button`)).toBe(0)
    expect(count(OLD_CARD, `<a class="card lift" href="/">`)).toBe(1)
    expect(count(OLD_CARD, `el('li', 'sfb-card')`)).toBe(1)
    expect(count(OLD_CARD, `box-shadow: var(--sfb-card-shadow);`)).toBe(0)
    expect(count(OLD_CARD, `// a card that is a link also rises (a lift)`)).toBe(0)
    expect(count(OLD_NOTICE, `return el('p', 'quiet', '现在没有人。')`)).toBe(1)
    expect(count(OLD_NOTICE, `<p class="unreachable">暂时取不到</p>`)).toBe(1)
    expect(count(OLD_NOTICE, `el('span', 'note', '已下课')`)).toBe(0)
    expect(count(TOOLTIP_ROLE, `<span role="tooltip" id="t">`)).toBe(1)
    expect(count(TOOLTIP_ROLE, `tip.setAttribute('role', 'tooltip')`)).toBe(1)
    expect(count(TOOLTIP_ROLE, `// its role is tooltip`)).toBe(0)
    expect(count(MENU, `<ul role="menu"><li role="none"><a role="menuitem">`)).toBe(2)
    expect(count(MENU, `b.setAttribute('aria-haspopup', 'menu')`)).toBe(1)
    expect(count(MENU, `<button aria-haspopup="menu">`)).toBe(1)
    expect(count(MENU, `<details class="menu">`)).toBe(0)
    expect(count(MENU, `label.setAttribute('aria-haspopup', 'dialog')`)).toBe(0)
    const pill = (css: string) => PILL.every((d) => d.test(css))
    expect(pill('padding: 0 0.5rem; border-radius: 999px; background: var(--sfb-bg-soft); font-size: 0.75rem;')).toBe(true)
    expect(pill('height: 0.5rem; border-radius: 999px; background: var(--sfb-bg-soft);')).toBe(false)
    expect(count(LOADING, `<p>正在读…</p>`)).toBe(1)
    expect(count(LOADING, `body.setAttribute('aria-busy', 'true')`)).toBe(1)
    expect(count(LOADING, `say('正在登录…')`)).toBe(0)
    expect(count(LOADING, `'正在上课'`)).toBe(0)
  })
})

/*
 * The `text` button (words in the link colour, no frame) is only for a link to another page. A way back to a list is
 * the shared back button; an action, opening more in place or loading more is a button that looks like one. So every
 * `text` one, written in a page (<Button variant="text">) or made in code (button({ variant: 'text' }), and the same
 * through buttonAttrs()), must have an address, must not be a <summary>, and must not say 回到.
 */
type TextUse = { file: string; call: string; words: string }

const TEXT_VARIANT = /variant(?:=|:\s*)["']text["']/g
const ASTRO_BUTTON = /<Button\b((?:=>|[^>])*?)(?:\/>|>([\s\S]*?)<\/Button>)/g
const CODE_BUTTON = /\b\w*[bB]utton(?:Attrs)?\(\s*\{/g

/** The object given to a call: from its `{` to the matching `}`. */
function objectAt(text: string, open: number): string {
  let depth = 0
  for (let i = open; i < text.length; i++) {
    if (text[i] === '{') depth++
    else if (text[i] === '}' && --depth === 0) return text.slice(open, i + 1)
  }
  return text.slice(open)
}

/** Every `text` button in one file's text, and how many times `variant` is set to text in it at all. */
function textUses(file: string, text: string): { uses: TextUse[]; all: number } {
  const uses: TextUse[] = []
  for (const m of text.matchAll(ASTRO_BUTTON)) {
    if (!/variant=["']text["']/.test(m[1])) continue
    uses.push({ file, call: m[1], words: (m[2] ?? '').replace(/<[^>]*>/g, '').trim() })
  }
  for (const m of text.matchAll(CODE_BUTTON)) {
    const obj = objectAt(text, m.index! + m[0].length - 1)
    if (!/variant:\s*["']text["']/.test(obj)) continue
    const label = obj.match(/label:\s*["'`]([^"'`]*)/)
    uses.push({ file, call: `${m[0]}${obj.slice(1)}`, words: label?.[1] ?? '' })
  }
  return { uses, all: text.match(TEXT_VARIANT)?.length ?? 0 }
}

function textProblems(uses: TextUse[]): string[] {
  const out: string[] = []
  for (const u of uses) {
    const hasHref = /\bhref(?:=|:)/.test(u.call)
    if (!hasHref) out.push(`${u.file}: a text button without an address (${u.words || u.call.trim()}). Use a button that looks like one: quiet, or the back button.`)
    if (/\bas=["']summary["']/.test(u.call) || /^buttonAttrs\(/.test(u.call.trim())) out.push(`${u.file}: a text button used for an action (${u.words || u.call.trim()}). Use quiet.`)
    if (u.words.startsWith('回到')) out.push(`${u.file}: a way back as a text link (${u.words}). Use components/ui/BackButton.astro or backButton() in lib/ui/back-button.ts.`)
  }
  return out
}

describe('text buttons', () => {
  const files = (readdirSync(ROOT, { recursive: true, encoding: 'utf8' }) as string[])
    .map((f) => relative(ROOT, join(ROOT, f)).split('\\').join('/'))
    .filter((rel) => /\.(astro|ts|mjs|js)$/.test(rel))

  it('are only links to other pages: with an address, not an action, not a way back', () => {
    const problems: string[] = []
    let found = 0
    let seen = 0
    for (const rel of files) {
      const { uses, all } = textUses(rel, readFileSync(join(ROOT, rel), 'utf8'))
      problems.push(...textProblems(uses))
      found += uses.length
      seen += all
      // Every `variant` set to text is in a <Button> or a call this test reads, so none gets past it.
      if (uses.length !== all) problems.push(`${rel}: ${all} text variants, ${uses.length} read. Write it as <Button variant="text" href=…> or button({ variant: 'text', href, … }).`)
    }
    expect(problems).toEqual([])
    expect(found).toBe(seen)
    expect(found).toBeGreaterThan(0)
  })

  it('every "load more" under a list has the one look', () => {
    const problems: string[] = []
    for (const rel of files) {
      const text = readFileSync(join(ROOT, rel), 'utf8')
      // A button whose words are 再看 … or 更早 …, written or made in code, and the wall's (its words from moreLabel()).
      for (const m of text.matchAll(ASTRO_BUTTON)) if (/^(?:再看|更早)/.test((m[2] ?? '').trim()) && !/LOAD_MORE_LOOK/.test(m[1])) problems.push(`${rel}: <Button>${m[2]}</Button>`)
      for (const m of text.matchAll(CODE_BUTTON)) {
        const obj = objectAt(text, m.index! + m[0].length - 1)
        if (/label:\s*(?:["'`](?:再看|更早)|moreLabel\()/.test(obj) && !/LOAD_MORE_LOOK/.test(obj)) problems.push(`${rel}: ${m[0]}${obj.slice(1)}`)
      }
    }
    expect(problems).toEqual([])
  })

  it('the patterns find what they are meant to, and leave the rest', () => {
    const check = (s: string) => textProblems(textUses('x', s).uses).length
    expect(check(`<Button variant="text" href="/docs/enroll/" iconEnd={ArrowRight}>看怎么报名</Button>`)).toBe(0)
    expect(check(`<Button variant="text" size="sm" data-resend>重新发送</Button>`)).toBe(1)
    expect(check(`<Button class="back" variant="text" size="sm" href="/art/" icon={ArrowLeft} data-back>回到画廊</Button>`)).toBe(1)
    expect(check(`<Button as="summary" variant="text">还有 2 个</Button>`)).toBe(2)
    expect(check(`button({ variant: 'text', size: 'sm', href: link.href, label: link.label })`)).toBe(0)
    expect(check(`uiButton({ variant: 'text', size: 'sm', label: words.more, className: 'pg-more' })`)).toBe(1)
    expect(check(`buttonAttrs({ variant: 'text', size: 'sm', className: 'cr-more' })`)).toBe(2)
    expect(check(`button({ variant: 'quiet', size: 'sm', label: '回到目录' })`)).toBe(0)
    expect(textUses('x', `const look = { variant: 'text' }`).uses).toHaveLength(0)
    expect(textUses('x', `const look = { variant: 'text' }`).all).toBe(1)
  })
})
