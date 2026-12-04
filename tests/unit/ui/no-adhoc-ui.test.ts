import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

/*
 * The site has one switch between options (components/ui/Segmented.astro, lib/ui/segmented.ts) and one loading
 * placeholder (components/ui/Skeleton.astro, lib/ui/skeleton.ts). Outside those, this test finds switches and loading
 * lines made by hand, so a new one is not added:
 *
 * - a switch: `aria-pressed`, a tab list or radio group by role (`role="tab"`, `tablist`, `radio`, `radiogroup`,
 *   also as a selector or set from code), a native radio input, or the old `sfb-segmented` class;
 * - a loading line: words such as 正在读 / 正在查 / 加载中, or `aria-busy` set by hand.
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

const LOADING = [/正在(?:读|查|看|加载|载入|获取|取)/g, /(?:加载|载入|读取)中/g, /连接中/g, /aria-busy|ariaBusy/g]

type Counts = Record<string, number>

/** How many times the patterns occur in each file of src/, the components' own files left out. */
function scan(patterns: RegExp[]): Counts {
  const out: Counts = {}
  for (const file of readdirSync(ROOT, { recursive: true, encoding: 'utf8' }) as string[]) {
    const rel = relative(ROOT, join(ROOT, file)).split('\\').join('/')
    if (!SCANNED.test(rel) || OWN.some((d) => rel.startsWith(d))) continue
    const text = readFileSync(join(ROOT, rel), 'utf8')
    const n = patterns.reduce((sum, re) => sum + (text.match(re)?.length ?? 0), 0)
    if (n) out[rel] = n
  }
  return out
}

/*
 * The switches made by hand before the shared one, to be moved onto it. Some marks stay for good, as they are not a
 * switch between options; the number left once a file is moved is in its note.
 */
const SWITCHES_ALLOWED: Counts = {
  // The framework tabs on the homepage: native radios that work without script.
  'components/home/Enroll.astro': 1,
  // Division, month and subject rows.
  'components/library/LibraryShelf.astro': 5,
  'lib/library/library-mount.ts': 2,
  // The 全景 / 社团 tabs and the wall row.
  'components/live/LiveCampus.astro': 8,
  'lib/live/live-mount.ts': 1,
  // The game tabs and the sort row; the like button's 2 stay (a single on-off button, which aria-pressed is right for).
  'components/poetry/PoetryClub.astro': 8,
  // The game tabs and the sort row; the like button's 1 stays.
  'lib/poetry/poetry-mount.ts': 2,
  // The wall row, on the wall page and on the live page.
  'components/wall/WallBoard.astro': 3,
  'lib/wall/wall-feed.ts': 1,
  'lib/wall/wall-mount.ts': 1,
  // The old shared class .sfb-segmented.
  'styles/starlight.css': 6,
}

/* The loading lines made by hand before the placeholder, to be moved onto it. */
const LOADING_ALLOWED: Counts = {
  'components/NoticeList.astro': 1,
  'components/SchoolRules.astro': 1,
  'components/StatusStrip.astro': 1,
  'components/home/NextSchoolDay.astro': 1,
  'components/library/LibraryShelf.astro': 1,
  'components/live/LiveCampus.astro': 6,
  'components/poetry/PoetryClub.astro': 2,
  'components/wall/WallBoard.astro': 1,
  'lib/library/library-mount.ts': 5,
  'lib/live/live-mount.ts': 2,
  'lib/poetry/poetry-mount.ts': 2,
  'lib/wall/wall-feed.ts': 3,
  'lib/wall/wall-mount.ts': 3,
}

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

describe('no hand-made switches or loading lines', () => {
  it('switches between options use the shared one', () => {
    expect(compare(scan(SWITCH), SWITCHES_ALLOWED, 'hand-made switch marks', 'components/ui/Segmented.astro or lib/ui/segmented.ts')).toEqual([])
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
    expect(count(SWITCH, `<section role="tabpanel">`)).toBe(0)
    expect(count(SWITCH, `<ul role="listbox"><li role="option" aria-selected="true">`)).toBe(0)
    expect(count(LOADING, `<p>正在读…</p>`)).toBe(1)
    expect(count(LOADING, `body.setAttribute('aria-busy', 'true')`)).toBe(1)
    expect(count(LOADING, `say('正在登录…')`)).toBe(0)
    expect(count(LOADING, `'正在上课'`)).toBe(0)
  })
})
