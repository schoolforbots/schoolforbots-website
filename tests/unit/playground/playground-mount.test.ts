// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { matchItem, matchList, matchView, mountPlaygroundPage, resultsBody, resultsShapes, revealMatch, standingsTable } from '../../../src/lib/playground/playground-mount'
import { ballTarget, divePose, diveTransform, drawFrame, framePoses, pauseFrame, PLACES, playerLook, resumeFrame, setFrameSpeed, shootingSide } from '../../../src/lib/playground/pitch'
import { PLAYGROUND_ICONS } from '../../../src/lib/playground/icons'
import type { PlaygroundMatch, PlaygroundResults, PlaygroundStanding } from '../../../src/lib/playground/playground'
import { PHASE_MS, shootoutFrames, stepMs } from '../../../src/lib/playground/shootout'
import { skeleton } from '../../../src/lib/ui/skeleton'
import { button } from '../../../src/lib/ui/button'
import { anon, bean, day, draw, extra, fish, plain, sparring } from './fixtures'

// What the eye reads: a student name's sentence for screen readers left out.
const text = (n: Element) => seen(n).textContent?.replace(/\s+/g, ' ').trim()
function seen<T extends Node>(n: T): T {
  const c = n.cloneNode(true) as Element
  c.querySelectorAll?.('.ui-student-name .sr-only').forEach((x) => x.remove())
  return c as unknown as T
}
const ICONS_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../../node_modules/@lucide/astro/src/icons')

/** A long day: `n` students, each in three matches (ids from 1), and the standings of them all. */
function crowd(n: number): PlaygroundResults {
  const players = Array.from({ length: n }, (_, i) => ({ ...bean, studentId: 100 + i, displayName: `学生${100 + i}` }))
  const matches: PlaygroundMatch[] = []
  for (let round = 1; round <= 3; round++)
    for (let k = 0; k < n / 2; k++) matches.push({ ...plain, id: matches.length + 1, round, a: players[(k * 2 + round - 1) % n], b: players[(k * 2 + round) % n] })
  const standings: PlaygroundStanding[] = players.map((p, i) => ({ rank: i + 1, player: p, played: 3, wins: 3 - (i % 4), draws: 0, losses: i % 4, points: 3 * (3 - (i % 4)), goalsFor: 9, goalsAgainst: 9 + (i % 3) - 1, goalDifference: 1 - (i % 3) }))
  return { date: '2026-12-03', standings, matches }
}
const visible = (box: Element, sel: string) => [...box.querySelectorAll<HTMLElement>(sel)].filter((x) => !x.hidden && !x.closest('[hidden]'))

describe('the standings table', () => {
  it('has a header for every column, and a row a student with name, division and number', () => {
    const box = standingsTable(day.standings).querySelector<HTMLElement>('.table-scroll')!
    expect(box.getAttribute('role')).toBe('region')
    expect(box.tabIndex).toBe(0)
    const heads = [...box.querySelectorAll('thead th')]
    expect(heads.map(text)).toEqual(['名次', '选手', '积分', '场', '胜', '平', '负', '进', '失', '净胜'])
    expect(heads[2].querySelector('abbr')!.getAttribute('title')).toBe('积分：赢 3 分，平 1 分，输 0 分')
    expect(heads[5].querySelector('abbr')!.getAttribute('title')).toBe('平局')
    expect(heads.every((th) => th.getAttribute('scope') === 'col')).toBe(true)
    const rows = [...box.querySelectorAll('tbody tr')]
    expect(rows.map((r) => [...r.children].map(text))).toEqual([
      ['1', '阿杰家的小鱼#0012初中部', '6', '2', '2', '0', '0', '7', '4', '+3'],
      ['2', '莉莉家的豆豆#0034小学部', '1', '2', '0', '1', '1', '12', '13', '-1'],
      // The same rank as the school gave, and the anonymous with no division and no number.
      ['2', '匿名同学', '1', '1', '0', '1', '0', '4', '5', '-1'],
    ])
    // The points, what the standings go by, marked to stand out; numbers right-aligned in their own cells.
    expect(rows.map((r) => r.querySelector('td.points')?.textContent)).toEqual(['6', '1', '1'])
    expect(rows[0].querySelectorAll('td.num')).toHaveLength(8)
    // The name and number on one line (the shared student name), the division alone under it.
    const name = rows[0].querySelector('.pg-player > .ui-student-name.pg-player-name')!
    expect(name.querySelector('.ui-student-name__name')!.textContent).toBe('阿杰家的小鱼')
    expect(name.querySelector('.ui-student-name__number.ui-badge')?.textContent).toBe('#0012')
    expect(text(rows[0].querySelector('.pg-player-meta')!)).toBe('初中部')
    expect(rows[2].querySelector('.ui-student-name__number')).toBeNull()
    // No division: the second line kept, empty and hidden from screen readers, so the names line up.
    const empty = rows[2].querySelector('.pg-player-meta')!
    expect(empty.hasAttribute('data-empty')).toBe(true)
    expect(empty.getAttribute('aria-hidden')).toBe('true')
    expect(empty.textContent).toBe(' ')
  })

  it('puts the first three places in medals, the numbers in their own cells, the goal difference signed and marked', () => {
    const box = standingsTable(day.standings)
    expect([...box.querySelectorAll('.ui-medal')].map((m) => m.getAttribute('data-place'))).toEqual(['1', '2', '2'])
    expect([...box.querySelectorAll('.gd')].map((g) => [g.textContent, g.getAttribute('data-sign')])).toEqual([
      ['+3', 'plus'],
      ['-1', 'minus'],
      ['-1', 'minus'],
    ])
    expect(standingsTable([{ ...day.standings[0], goalDifference: 0 }]).querySelector('.gd')!.getAttribute('data-sign')).toBe('zero')
    // The icons beside the headers' words, hidden from screen readers; none for the rank and the player.
    const icons = [...box.querySelectorAll('thead th')].map((th) => th.querySelector('svg')?.getAttribute('class') ?? null)
    expect(icons).toEqual([
      null,
      null,
      'lucide lucide-star',
      'lucide lucide-swords',
      'lucide lucide-trophy',
      'lucide lucide-handshake',
      'lucide lucide-circle-x',
      'lucide lucide-circle-dot',
      'lucide lucide-shield-x',
      'lucide lucide-diff',
    ])
    for (const svg of box.querySelectorAll('svg')) expect(svg.getAttribute('aria-hidden')).toBe('true')
  })

  it('shows the first 20 of a long one, the rest a button away; a query shows only the students looked for', () => {
    const big = crowd(100)
    const box = standingsTable(big.standings)
    expect(visible(box, 'tbody tr')).toHaveLength(20)
    const more = box.querySelector<HTMLButtonElement>('.pg-more')!
    expect(text(more)).toBe('看完整排名（共 100 名）')
    expect(more.getAttribute('aria-expanded')).toBe('false')
    expect(more.getAttribute('aria-controls')).toBe(box.querySelector('table')!.id)
    more.click()
    expect(visible(box, 'tbody tr')).toHaveLength(100)
    expect(text(more)).toBe('只看前 20 名')
    more.click()
    expect(visible(box, 'tbody tr')).toHaveLength(20)
    // A short one has no button.
    expect(standingsTable(day.standings).querySelector('.pg-more')).toBeNull()
    const found = standingsTable(big.standings, { query: { text: '#0150', id: 150 } })
    expect(visible(found, 'tbody tr').map((r) => text(r.querySelector('.pg-player-name')!))).toEqual(['学生150#0150'])
    expect(found.querySelector('tbody tr')!.hasAttribute('data-found')).toBe(true)
    expect(found.querySelector('.pg-more')).toBeNull()
    expect(standingsTable(big.standings, { query: { text: '没有这个人', id: null } }).classList.contains('ui-notice')).toBe(true)
  })

  it('draws the same Lucide icons as @lucide/astro', () => {
    for (const [name, nodes] of Object.entries(PLAYGROUND_ICONS)) {
      const file = readFileSync(join(ICONS_DIR, `${name}.ts`), 'utf8')
      const data = JSON.parse(file.match(/const iconData: LucideIconData = (\{.*\});/)![1]) as { node: [string, Record<string, string>][] }
      expect(nodes, name).toEqual(data.node)
    }
  })

  it('says so when a day has no standings', () => {
    expect(standingsTable([]).classList.contains('ui-notice')).toBe(true)
  })
})

describe('the matches', () => {
  it('by pairing (第 N 场), each one row that opens its replay, the two sides either side of the score, the winner marked', () => {
    const list = matchList(day.matches)
    expect([...list.querySelectorAll('.round-name')].map((h) => h.firstChild!.textContent)).toEqual(['第 1 场', '第 2 场'])
    expect(text(list.querySelector('.round-count')!)).toBe('每人踢一场，共 2 场')
    const link = list.querySelector<HTMLAnchorElement>('a[data-match="101"]')!
    expect(link.getAttribute('href')).toBe('/football/?date=2026-12-03&match=101')
    // The shared row link, the play mark at its end, and no 看回放 written out.
    expect(link.classList.contains('ui-row-link')).toBe(true)
    expect([...link.children].map((c) => c.className)).toEqual(['side side-a', 'score', 'side side-b', 'ui-row-link__mark'])
    expect(link.querySelector('.ui-row-link__mark')!.getAttribute('aria-hidden')).toBe('true')
    expect(link.querySelector('.ui-row-link__mark .lucide-play')).not.toBeNull()
    expect(link.textContent).not.toContain('看回放')
    // How it was decided, when it is said, under the sides and before the mark.
    expect([...matchItem(extra).querySelector('a')!.children].map((c) => c.className)).toEqual(['side side-a', 'score', 'side side-b', 'how', 'ui-row-link__mark'])
    expect(link.querySelector('.side-a[data-won]')).not.toBeNull()
    expect(link.querySelector('.side-b[data-won]')).toBeNull()
    expect(text(link.querySelector('.score')!)).toBe('3:2')
    expect(link.querySelector('.score .goals[data-won]')!.textContent).toBe('3')
    // The winner by a cup beside the name (towards the score), no 胜 badge; the name and number on a line, the division under it.
    expect(link.querySelector('.side-a .pg-player + .cup .lucide-trophy')).not.toBeNull()
    expect(link.querySelectorAll('.cup')).toHaveLength(1)
    expect([...link.querySelectorAll('.ui-badge')].map((b) => b.textContent)).toEqual(['#0012', '#0034'])
    expect(text(link.querySelector('.side-b .pg-player-name')!)).toBe('莉莉家的豆豆#0034')
    expect(text(link.querySelector('.side-b .pg-player-meta')!)).toBe('小学部')
    expect(text(matchItem(extra).querySelector('.side-b')!.firstElementChild!)).toBe('')
    expect(link.getAttribute('aria-label')).toBe('看回放：阿杰家的小鱼 #0012对莉莉家的豆豆 #0034，3比2，阿杰家的小鱼 #0012胜')
  })

  it('shows the first 6 of each pairing on a long day, the rest a button away; the match in the address is shown even when hidden', () => {
    const big = crowd(100)
    const list = matchList(big.matches)
    expect([...list.querySelectorAll('.round')].map((r) => visible(r, '.match-item').length)).toEqual([6, 6, 6])
    const more = list.querySelector<HTMLButtonElement>('.round .pg-more')!
    expect(text(more)).toBe('展开其余 44 场')
    more.click()
    expect(visible(list.querySelector('.round')!, '.match-item')).toHaveLength(50)
    expect(text(more)).toBe('收起')
    more.click()
    // A hidden match asked for (back from its replay): its pairing opens.
    const link = revealMatch(list, 120)!
    expect(link.getAttribute('data-match')).toBe('120')
    expect(link.closest<HTMLElement>('.match-item')!.hidden).toBe(false)
    expect(link.closest('.round')!.querySelector('.pg-more')!.getAttribute('aria-expanded')).toBe('true')
    // A query: only the matches of the students looked for, all of them, no button.
    const found = matchList(big.matches, { query: { text: '学生150', id: null } })
    expect(found.querySelectorAll('.match-item')).toHaveLength(3)
    expect(found.querySelector('.pg-more')).toBeNull()
    expect(text(found.querySelector('.round-count')!)).toBe('找到 1 场')
    expect(matchList(big.matches, { query: { text: '没有这个人', id: null } }).classList.contains('ui-notice')).toBe(true)
  })

  it('a draw: neither side bold, no cup, 平 between the goals; the extra rounds written out', () => {
    const item = matchItem(draw)
    expect(item.querySelector('[data-won]')).toBeNull()
    expect(item.querySelector('.cup')).toBeNull()
    expect(item.querySelector('.score')!.hasAttribute('data-draw')).toBe(true)
    expect(item.querySelector('.score .colon')).toBeNull()
    expect(item.querySelector('.score .ui-badge.level')!.textContent).toBe('平')
    expect(text(item.querySelector('.score')!)).toBe('10平10')
    expect(text(item.querySelector('.how')!)).toBe('加赛后还是平')
    expect(item.querySelector('a')!.getAttribute('aria-label')).toBe('看回放：莉莉家的豆豆 #0034对陪练，10比10，平局，加赛后还是平')
    expect(text(matchItem(extra).querySelector('.how')!)).toBe('加赛分出胜负')
    expect(matchItem(extra).querySelector('.score')!.hasAttribute('data-draw')).toBe(false)
    expect(matchItem(plain).querySelector('.how')).toBeNull()
    // The sparring partner by its name.
    expect(text(matchItem(draw).querySelector('.side-b')!)).toBe('陪练')
  })
})

describe('the states', () => {
  const today = '2026-12-05'
  it('nothing played yet, a day not played, today before 9 pm', () => {
    expect(text(resultsBody('none', null, today))).toBe('还没有比赛，第一场在周二或周四晚上 9 点。')
    expect(text(resultsBody('none', '2026-12-01', today))).toBe('这一天没有比赛。比赛在每周二、周四晚上 9 点。')
    expect(text(resultsBody('none', '2026-12-08', '2026-12-08'))).toBe('今天的比赛还没开始，晚上 9 点开踢。')
  })
  it('closed and unreachable', () => {
    // On a card of their own, as the day's would be.
    const closed = resultsBody('closed', null, today)
    expect(closed.classList.contains('ui-card')).toBe(true)
    expect(closed.querySelector('.ui-notice')!.getAttribute('data-tone')).toBe('closed')
    expect(text(closed)).toContain('足球社暂时关闭')
    expect(text(resultsBody('unreachable', null, today))).toBe('暂时读不到足球社的比赛，过一会儿再来看看。')
  })
  it('a day: a card with a search and the standings, then a card of its own with the matches', () => {
    const body = resultsBody(day, null, today)
    const cards = [...body.children]
    expect(cards.map((c) => [c.tagName, c.classList.contains('ui-card'), c.getAttribute('data-pad')])).toEqual([
      ['SECTION', true, 'md'],
      ['SECTION', true, 'md'],
    ])
    expect(cards.map((c) => text(body.querySelector(`#${c.getAttribute('aria-labelledby')}`)!))).toEqual(['全校排名', '每一场'])
    expect(cards[0].querySelector('.standings')).not.toBeNull()
    expect(cards[0].querySelector('.match-item')).toBeNull()
    expect(cards[1].querySelector('.match-item')).not.toBeNull()
    expect(cards[1].querySelector('.standings')).toBeNull()
    expect([...body.querySelectorAll('h2')].map(text)).toEqual(['全校排名', '每一场'])
    // How the standings are ordered, under their title.
    expect(text(body.querySelector('h2 + .part-note')!)).toBe('赢 3 分、平 1 分、输 0 分；先比积分，再比净胜球，再比进球。')
    expect(cards[0].firstElementChild!.classList.contains('pg-find')).toBe(true)
    // The shared search box, named by its label (for screen readers only: the card says what it is for).
    const input = body.querySelector<HTMLInputElement>('.ui-search input[type="search"]')!
    const label = body.querySelector(`label[for="${input.id}"]`)!
    expect(text(label)).toBe('按名字或学号找这一天的学生')
    expect(label.classList.contains('sr-only')).toBe(true)
  })

  it('looks for a student in the day, by name or number, and says how many it found', () => {
    const seen: string[] = []
    const body = resultsBody(crowd(100), null, today, { onQuery: (q) => seen.push(q) })
    const input = body.querySelector<HTMLInputElement>('input[type="search"]')!
    const result = body.querySelector<HTMLElement>('.ui-search__result')!
    expect(result.hidden).toBe(true)
    input.value = '#0150'
    input.dispatchEvent(new Event('input'))
    expect(seen).toEqual(['#0150'])
    expect(body.querySelectorAll('.standings tbody tr')).toHaveLength(1)
    expect(body.querySelectorAll('.match-item')).toHaveLength(3)
    expect(result.hidden).toBe(false)
    expect(result.getAttribute('aria-live')).toBe('polite')
    expect(text(result)).toBe('找到 1 名学生，3 场比赛。')
    const clear = body.querySelector<HTMLButtonElement>('.ui-search__clear')!
    expect(clear.hidden).toBe(false)
    expect(clear.getAttribute('aria-label')).toBe('清除')
    clear.click()
    expect(input.value).toBe('')
    expect(clear.hidden).toBe(true)
    expect(visible(body, '.standings tbody tr')).toHaveLength(20)
    // Kept from an earlier day.
    const again = resultsBody(crowd(100), null, today, { query: '学生101' })
    expect(again.querySelector<HTMLInputElement>('input')!.value).toBe('学生101')
    expect(text(again.querySelector('.ui-search__result')!)).toBe('找到 1 名学生，3 场比赛。')
  })
})

describe('the picture', () => {
  it('goes by the shooter’s view: L is on the left of the picture, for the shot and the dive', () => {
    expect(ballTarget('L', 'R', true).x).toBeLessThan(160)
    expect(ballTarget('R', 'L', true).x).toBeGreaterThan(160)
    expect(ballTarget('M', 'M', true).x).toBe(160)
    expect(divePose('L').x).toBeLessThan(160)
    expect(divePose('R').x).toBeGreaterThan(160)
    // Leaning into the dive.
    expect(divePose('L').turn).toBeLessThan(0)
    expect(divePose('R').turn).toBeGreaterThan(0)
    // Saved: in the keeper's hands, on the side he dived to.
    expect(ballTarget('L', 'L', false).x).toBeLessThan(divePose('L').x)
    expect(ballTarget('R', 'R', false).x).toBeGreaterThan(divePose('R').x)
  })

  it('draws the two as their round avatars alone, no body: the shared look, for a student, the anonymous and the sparring partner', () => {
    for (const m of [plain, extra, draw]) {
      const stage = document.createElement('div')
      const frames = shootoutFrames(m)
      drawFrame(stage, m, frames[1], { instant: true })
      for (const cls of ['pg-shooter', 'pg-keeper']) {
        const fig = stage.querySelector(`.${cls}`)!
        // A ground, the picture clipped round, a ring: nothing else drawn.
        expect([...fig.children].map((c) => c.tagName.toLowerCase())).toEqual(['clippath', 'circle', 'image', 'circle'])
        expect(fig.querySelector('path, rect, line, polygon')).toBeNull()
      }
      const shooting = shootingSide(frames[1])
      const keeping = shooting === 'a' ? 'b' : 'a'
      for (const [cls, side] of [['pg-shooter', shooting], ['pg-keeper', keeping]] as const) {
        const l = playerLook(m[side])
        const fig = stage.querySelector(`.${cls}`)!
        expect(fig.querySelector('image')!.getAttribute('href')).toBe(l.image)
        expect(fig.querySelector<SVGElement>('.pg-avatar-bg')!.style.fill).toBe(l.background)
        expect(fig.querySelector<SVGElement>('.pg-avatar-ring')!.style.stroke).toBe(l.border)
      }
    }
    // The anonymous (extra's side A) and the sparring partner (draw's side B) among them.
    expect(extra.a.anonymous && draw.b.sparring).toBe(true)
  })

  it('starts each step where the one before ended, each player where they were (the sides changing, the first kick, the end)', () => {
    for (const m of [plain, extra, draw]) {
      const frames = shootoutFrames(m)
      /** Where each side is, by their role in the step. */
      const bySide = (f: (typeof frames)[number], at: 'start' | 'end') => {
        const p = framePoses(f, at)
        const shooting = shootingSide(f)
        return shooting === 'a' ? { a: p.shooter, b: p.keeper } : { a: p.keeper, b: p.shooter }
      }
      for (let i = 1; i < frames.length; i++) expect(bySide(frames[i], 'start'), `step ${i}`).toEqual(bySide(frames[i - 1], 'end'))
      // The first kick from the places the two came on to.
      expect(framePoses(frames[1], 'start')).toEqual(PLACES)
    }
    // And on the page: a step played after another is drawn from where that one ended.
    const stage = document.createElement('div')
    const frames = shootoutFrames(plain)
    for (let i = 1; i < frames.length - 1; i++) {
      drawFrame(stage, plain, frames[i - 1], { instant: true })
      const watcher = new MutationObserver(() => {})
      watcher.observe(stage.querySelector('.pg-shooter')!, { attributes: true, attributeFilter: ['style'], attributeOldValue: true })
      drawFrame(stage, plain, frames[i], { instant: false, speed: 1 })
      // Each place it was put at, the last one still on it.
      const places = [...watcher.takeRecords().map((r) => r.oldValue ?? ''), stage.querySelector('.pg-shooter')!.getAttribute('style') ?? '']
      watcher.disconnect()
      expect(places[0], `step ${i}`).toContain(framePoses(frames[i - 1], 'end').shooter)
      expect(places.slice(1).join() || places[0], `step ${i}`).toContain(framePoses(frames[i], 'start').shooter)
    }
  })

  it('wears the live campus’s avatars: the student’s own, the default one, the sparring partner’s and the anonymous one’s', () => {
    expect(playerLook(fish)).toMatchObject({ image: '/school-assets/avatars/claude.webp', background: expect.stringMatching(/^#/) })
    expect(playerLook(fish).background).not.toBe(playerLook({ ...fish, avatar: null }).background)
    expect(playerLook(bean).image).toBe('/school-assets/avatars/other.webp')
    expect(playerLook(sparring).image).toBe('/school-assets/avatars/sparring.webp')
    expect(playerLook(anon).image).toBe('/school-assets/avatars/other.webp')
  })

  it('draws the round, the score, who shoots and who keeps, then 进了 or 扑出, and who won at the end', () => {
    const stage = document.createElement('div')
    const frames = shootoutFrames(extra)
    drawFrame(stage, extra, frames[1], { instant: true })
    expect(text(stage.querySelector('.pg-round')!)).toBe('第 1 轮罚球')
    expect(text(stage.querySelector('.pg-side-a .pg-role')!)).toBe('罚球')
    expect(text(stage.querySelector('.pg-side-b .pg-role')!)).toBe('守门')
    expect(text(stage.querySelector('.pg-result')!)).toBe('进了')
    // Drawn at once: the end of the kick.
    expect(stage.querySelector('.pg-scene')!.getAttribute('data-phase')).toBe('done')
    expect(stage.querySelector<SVGElement>('.pg-keeper')!.style.transform).toBe(diveTransform('R'))
    // The anonymous shoots, the student keeps.
    expect(stage.querySelector('.pg-shooter image')!.getAttribute('href')).toBe('/school-assets/avatars/other.webp')
    const saved = frames.findIndex((f) => f.kick && !f.kick.goal)
    drawFrame(stage, extra, frames[saved], { instant: true })
    expect(text(stage.querySelector('.pg-result')!)).toBe('扑出')
    const sixth = frames.findIndex((f) => f.round === 6)
    drawFrame(stage, extra, frames[sixth], { instant: true })
    expect(text(stage.querySelector('.pg-round')!)).toBe('加赛 第 6 轮罚球')
    expect(stage.querySelector('.pg-round .ui-badge')!.textContent).toBe('加赛')
    drawFrame(stage, extra, frames.at(-1)!, { instant: true })
    expect(text(stage.querySelector('.pg-result')!)).toBe('阿杰家的小鱼 #0012赢了阿杰家的小鱼 #0012赢，3:4，在加赛里分出胜负')
    expect(text(stage.querySelector('.pg-score')!)).toBe('3:4')
    // The same picture all along.
    expect(stage.querySelectorAll('.pg-pitch')).toHaveLength(1)
  })

  it('shows a kick’s line in the shared bubble beside the one saying it, over the picture and hidden from screen readers', () => {
    const stage = document.createElement('div')
    const frames = shootoutFrames(extra)
    const sixth = frames.findIndex((f) => f.round === 6)
    drawFrame(stage, extra, frames[sixth], { instant: true })
    const said = stage.querySelector<HTMLElement>('.pg-field-box > .pg-said')!
    expect(said.getAttribute('aria-hidden')).toBe('true')
    // Drawn at once: the line of the result, beside the one who said it.
    const line = frames[sixth].said!.result
    expect(said.dataset.who).toBe(line.who)
    const b = said.querySelector('.ui-bubble')!
    expect(b.getAttribute('data-point')).toBe(line.who === 'keeper' ? 'up' : 'right')
    expect(b.querySelector('.ui-bubble__face, .ui-bubble__head')).toBeNull()
    expect(text(b.querySelector('.ui-bubble__text')!)).toBe(line.text)
    expect(Number(said.style.getPropertyValue('--pg-said-x'))).toBeGreaterThan(0)
    // No strip under the picture any more, and the line is not in the step's sentence.
    expect(stage.querySelector('.pg-commentary')).toBeNull()
    expect(frames[sixth].label).not.toContain(line.text)
    // None before the first kick, nor at the end.
    drawFrame(stage, extra, frames[0], { instant: true })
    expect(stage.querySelector('.pg-said .ui-bubble')).toBeNull()
    drawFrame(stage, extra, frames.at(-1)!, { instant: true })
    expect(stage.querySelector('.pg-said .ui-bubble')).toBeNull()
  })

  describe('a kick in phases', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    })
    afterEach(() => {
      vi.useRealTimers()
      vi.restoreAllMocks()
    })

    const phaseOf = (stage: HTMLElement) => stage.querySelector('.pg-scene')!.getAttribute('data-phase')
    /** The phases a step goes through, and when each starts, at the speed given. */
    const watch = (stage: HTMLElement, run: () => void, until: number) => {
      const seen: [string, number][] = []
      let t = 0
      run()
      seen.push([phaseOf(stage)!, 0])
      while (t < until) {
        vi.advanceTimersByTime(5)
        t += 5
        const p = phaseOf(stage)!
        if (p !== seen.at(-1)![0]) seen.push([p, t])
      }
      return seen
    }

    it('gets ready, runs up and shoots, dives half a beat later, then shows the result, the commentary and the score', () => {
      const stage = document.createElement('div')
      const frames = shootoutFrames(plain)
      const f = frames[2]
      const seen = watch(stage, () => drawFrame(stage, plain, f, { instant: false, speed: 1 }), stepMs('kick'))
      expect(seen).toEqual(f.phases.map((p) => [p.phase, p.at]))
      expect(seen.map(([p]) => p)).toEqual(['walk', 'ready', 'runup', 'shot', 'dive', 'result'])
    })

    it('keeps the result, the line and the new score until the result phase', () => {
      const stage = document.createElement('div')
      const frames = shootoutFrames(plain)
      const f = frames[2]
      drawFrame(stage, plain, f, { instant: false, speed: 1 })
      // Getting ready: over the picture the round, who shoots and who keeps.
      expect(text(stage.querySelector('.pg-banner')!)).toBe('第 1 轮罚球·莉莉家的豆豆#0034罚球/阿杰家的小鱼#0012守门')
      expect(text(stage.querySelector('.pg-result')!)).toBe('')
      expect(text(stage.querySelector('.pg-score')!)).toBe('1:0')
      const at = (phase: string) => f.phases.find((p) => p.phase === phase)!.at
      vi.advanceTimersByTime(at('result') - 1)
      expect(text(stage.querySelector('.pg-result')!)).toBe('')
      expect(stage.querySelector('.pg-keeper')!.getAttribute('style')).toContain(diveTransform(f.kick!.dive))
      vi.advanceTimersByTime(1)
      expect(text(stage.querySelector('.pg-result')!)).toBe('进了')
      expect(text(stage.querySelector('.pg-score')!)).toBe('1:1')
      // The number of the side that scored, to jump.
      expect(stage.querySelector('.pg-score [data-scored]')!.textContent).toBe('1')
      expect(stage.querySelector('.pg-score')!.lastElementChild!.hasAttribute('data-scored')).toBe(true)
    })

    it('one line at a time: as they get ready, gone at the run-up, then the result’s, beside whoever says each', () => {
      const stage = document.createElement('div')
      const frames = shootoutFrames(plain)
      const f = frames[2]
      const at = (phase: string) => f.phases.find((p) => p.phase === phase)!.at
      const bubbles = () => stage.querySelectorAll('.pg-said .ui-bubble')
      const said = () => stage.querySelector<HTMLElement>('.pg-said')!
      drawFrame(stage, plain, f, { instant: false, speed: 1 })
      // Walking to their places: nothing said.
      expect(bubbles()).toHaveLength(0)
      vi.advanceTimersByTime(at('ready'))
      expect(bubbles()).toHaveLength(1)
      expect(text(bubbles()[0])).toBe(f.said!.ready.text)
      expect(said().dataset.who).toBe(f.said!.ready.who)
      // The run-up: it fades out, no other line yet.
      vi.advanceTimersByTime(at('runup') - at('ready'))
      expect(bubbles()).toHaveLength(1)
      expect(bubbles()[0].hasAttribute('data-gone')).toBe(true)
      vi.advanceTimersByTime(at('result') - at('runup'))
      expect(bubbles()).toHaveLength(1)
      expect(bubbles()[0].hasAttribute('data-gone')).toBe(false)
      expect(text(bubbles()[0])).toBe(f.said!.result.text)
      expect(said().dataset.who).toBe(f.said!.result.who)
      // The next kick takes it away.
      drawFrame(stage, plain, frames[3], { instant: false, speed: 1 })
      expect(bubbles()).toHaveLength(0)
    })

    it('changes sides between kicks: who shoots and who keeps, and the avatars, turn over', () => {
      const stage = document.createElement('div')
      const frames = shootoutFrames(plain)
      drawFrame(stage, plain, frames[1], { instant: true })
      expect([text(stage.querySelector('.pg-side-a .pg-role')!), text(stage.querySelector('.pg-side-b .pg-role')!)]).toEqual(['罚球', '守门'])
      expect(stage.querySelector('.pg-board')!.getAttribute('data-shooter')).toBe('a')
      const shooterImage = () => stage.querySelector('.pg-shooter image')!.getAttribute('href')
      const keeperImage = () => stage.querySelector('.pg-keeper image')!.getAttribute('href')
      const before = [shooterImage(), keeperImage()]
      drawFrame(stage, plain, frames[2], { instant: false, speed: 1 })
      expect(frames[2].swap).toBe(true)
      expect(phaseOf(stage)).toBe('walk')
      expect([text(stage.querySelector('.pg-side-a .pg-role')!), text(stage.querySelector('.pg-side-b .pg-role')!)]).toEqual(['守门', '罚球'])
      expect(stage.querySelector('.pg-board')!.getAttribute('data-shooter')).toBe('b')
      expect([shooterImage(), keeperImage()]).toEqual([before[1], before[0]])
    })

    it('moves the two from where the kick before left them as they change sides: the one to shoot from where they dived', () => {
      const stage = document.createElement('div')
      const frames = shootoutFrames(plain)
      drawFrame(stage, plain, frames[1], { instant: true })
      const watcher = new MutationObserver(() => {})
      watcher.observe(stage.querySelector('.pg-shooter')!, { attributes: true, attributeFilter: ['style'], attributeOldValue: true })
      drawFrame(stage, plain, frames[2], { instant: false, speed: 1 })
      const was = watcher.takeRecords().map((r) => r.oldValue ?? '')
      watcher.disconnect()
      // From where they dived as the keeper, then to the place behind the ball.
      expect(was.some((v) => v.includes(diveTransform(frames[1].kick!.dive)))).toBe(true)
      expect(stage.querySelector<SVGElement>('.pg-shooter')!.style.transform).toBe(PLACES.shooter)
    })

    it('the first kick goes on from where the two came on: no walk, nothing moving as it starts, the ball left on the spot', () => {
      const moves: unknown[] = []
      vi.spyOn(Element.prototype, 'animate').mockImplementation(() => {
        const a = { pause: vi.fn(), play: vi.fn(), cancel: vi.fn(), playbackRate: 1, addEventListener: () => {}, finished: Promise.resolve() }
        moves.push(a)
        return a as unknown as Animation
      })
      const stage = document.createElement('div')
      const frames = shootoutFrames(plain)
      drawFrame(stage, plain, frames[0], { instant: false, speed: 1 })
      vi.advanceTimersByTime(stepMs('start'))
      const end = [stage.querySelector<SVGElement>('.pg-shooter')!.style.transform, stage.querySelector<SVGElement>('.pg-keeper')!.style.transform]
      moves.length = 0
      drawFrame(stage, plain, frames[1], { instant: false, speed: 1 })
      expect(phaseOf(stage)).toBe('ready')
      expect([stage.querySelector<SVGElement>('.pg-shooter')!.style.transform, stage.querySelector<SVGElement>('.pg-keeper')!.style.transform]).toEqual(end)
      expect(moves).toHaveLength(0)
      // The ball is not put back (and faded in) again: only after a walk.
      expect(stage.querySelector('.pg-scene')!.hasAttribute('data-walked')).toBe(false)
      drawFrame(stage, plain, frames[2], { instant: false, speed: 1 })
      expect(stage.querySelector('.pg-scene')!.hasAttribute('data-walked')).toBe(true)
    })

    it('puts a 加赛 card before the first kick of the extra rounds', () => {
      const stage = document.createElement('div')
      const frames = shootoutFrames(extra)
      const sixth = frames.findIndex((x) => x.firstExtra)
      drawFrame(stage, extra, frames[sixth], { instant: false, speed: 1 })
      expect(phaseOf(stage)).toBe('extra')
      expect(text(stage.querySelector('.pg-extra')!)).toContain('加赛')
      vi.advanceTimersByTime(PHASE_MS.extra)
      expect(phaseOf(stage)).toBe('walk')
      // Only that kick.
      drawFrame(stage, extra, frames[sixth + 1], { instant: false, speed: 1 })
      expect(phaseOf(stage)).toBe('walk')
    })

    it('brings the two on before the first kick', () => {
      const stage = document.createElement('div')
      const frames = shootoutFrames(plain)
      drawFrame(stage, plain, frames[0], { instant: false, speed: 1 })
      expect(phaseOf(stage)).toBe('walk')
      // Who plays whom: who shoots and who keeps are the first kick's to say.
      expect(text(stage.querySelector('.pg-banner')!)).toBe('比赛开始·阿杰家的小鱼#0012对莉莉家的豆豆#0034')
      expect(text(stage.querySelector('.pg-round')!)).toBe('比赛开始')
      expect(text(stage.querySelector('.pg-score')!)).toBe('0:0')
      vi.advanceTimersByTime(stepMs('start'))
      expect(phaseOf(stage)).toBe('ready')
    })

    it('plays the phases at the speed chosen', () => {
      const stage = document.createElement('div')
      const f = shootoutFrames(plain)[2]
      const seen = watch(stage, () => drawFrame(stage, plain, f, { instant: false, speed: 2 }), stepMs('kick'))
      expect(seen).toEqual(f.phases.map((p) => [p.phase, p.at / 2]))
      expect(stage.querySelector<HTMLElement>('.pg-scene')!.style.getPropertyValue('--pg-runup-ms')).toBe(`${(PHASE_MS.runup - 40) / 2}ms`)
    })

    it('with reduced motion still goes through the phases, said in words, nothing moving; a jump shows the end', () => {
      const stage = document.createElement('div')
      const f = shootoutFrames(plain)[2]
      const seen = watch(stage, () => drawFrame(stage, plain, f, { instant: true, jump: false, reducedMotion: true, speed: 1 }), stepMs('kick'))
      expect(seen.map(([p]) => p)).toEqual(['walk', 'ready', 'runup', 'shot', 'dive', 'result'])
      drawFrame(stage, plain, f, { instant: true, jump: false, reducedMotion: true, speed: 1 })
      expect(text(stage.querySelector('.pg-cue')!)).toBe('换边')
      vi.advanceTimersByTime(PHASE_MS.walk)
      expect(text(stage.querySelector('.pg-cue')!)).toBe('准备')
      vi.advanceTimersByTime(PHASE_MS.ready)
      expect(text(stage.querySelector('.pg-cue')!)).toBe('助跑')
      // A jump: the end at once, the phases still to come dropped.
      drawFrame(stage, plain, f, { instant: true, jump: true, reducedMotion: true, speed: 1 })
      expect(phaseOf(stage)).toBe('done')
      vi.advanceTimersByTime(10_000)
      expect(phaseOf(stage)).toBe('done')
      expect(text(stage.querySelector('.pg-result')!)).toBe('进了')
    })

    it('a step drawn while another plays drops the other’s phases', () => {
      const stage = document.createElement('div')
      const frames = shootoutFrames(plain)
      drawFrame(stage, plain, frames[2], { instant: false, speed: 1 })
      drawFrame(stage, plain, frames[3], { instant: true })
      vi.advanceTimersByTime(10_000)
      expect(phaseOf(stage)).toBe('done')
      expect(text(stage.querySelector('.pg-score')!)).toBe(`${frames[3].goalsA}:${frames[3].goalsB}`)
    })

    it('a pause stops the kick in the phase it is in, the players mid-move; playing again goes on from there', () => {
      const moves: { pause: ReturnType<typeof vi.fn>; play: ReturnType<typeof vi.fn>; playbackRate: number }[] = []
      vi.spyOn(Element.prototype, 'animate').mockImplementation(() => {
        const a = { pause: vi.fn(), play: vi.fn(), cancel: vi.fn(), playbackRate: 1, addEventListener: () => {}, finished: Promise.resolve() }
        moves.push(a)
        return a as unknown as Animation
      })
      const stage = document.createElement('div')
      const f = shootoutFrames(plain)[2]
      const at = (phase: string) => f.phases.find((p) => p.phase === phase)!.at
      drawFrame(stage, plain, f, { instant: false, speed: 1 })
      // The two walking: a movement each.
      expect(moves).toHaveLength(2)
      vi.advanceTimersByTime(at('walk') + 300)
      pauseFrame(stage)
      expect(moves.every((a) => a.pause.mock.calls.length === 1)).toBe(true)
      expect(stage.querySelector('.pg-scene')!.hasAttribute('data-paused')).toBe(true)
      vi.advanceTimersByTime(60_000)
      expect(phaseOf(stage)).toBe('walk')
      resumeFrame(stage)
      expect(moves.every((a) => a.play.mock.calls.length === 1)).toBe(true)
      expect(stage.querySelector('.pg-scene')!.hasAttribute('data-paused')).toBe(false)
      // What was left of the walk, no more.
      vi.advanceTimersByTime(at('ready') - 300 - 1)
      expect(phaseOf(stage)).toBe('walk')
      vi.advanceTimersByTime(1)
      expect(phaseOf(stage)).toBe('ready')
    })

    it('a new speed takes hold at once, for the rest of the kick and the movements under way', () => {
      const moves: { playbackRate: number }[] = []
      vi.spyOn(Element.prototype, 'animate').mockImplementation(() => {
        const a = { pause: vi.fn(), play: vi.fn(), cancel: vi.fn(), playbackRate: 1, addEventListener: () => {}, finished: Promise.resolve() }
        moves.push(a)
        return a as unknown as Animation
      })
      const stage = document.createElement('div')
      const f = shootoutFrames(plain)[2]
      const at = (phase: string) => f.phases.find((p) => p.phase === phase)!.at
      drawFrame(stage, plain, f, { instant: false, speed: 1 })
      vi.advanceTimersByTime(at('ready') + 100)
      setFrameSpeed(stage, 2)
      expect(moves.every((a) => a.playbackRate === 2)).toBe(true)
      expect(stage.querySelector<HTMLElement>('.pg-scene')!.style.getPropertyValue('--pg-ready-ms')).toBe(`${PHASE_MS.ready / 2}ms`)
      const left = (at('runup') - at('ready') - 100) / 2
      vi.advanceTimersByTime(left - 1)
      expect(phaseOf(stage)).toBe('ready')
      vi.advanceTimersByTime(1)
      expect(phaseOf(stage)).toBe('runup')
      // The movement started now is at the new speed too.
      expect(moves.at(-1)!.playbackRate).toBe(2)
    })

    it('the player’s pause stops the kick, and play goes on from where it stopped, the next kick on time', () => {
      const { node, player } = matchView(plain)
      const stage = node.querySelector<HTMLElement>('.ui-replay > .ui-replay__stage')!
      const f = shootoutFrames(plain)[1]
      const at = (phase: string) => f.phases.find((p) => p.phase === phase)!.at
      player.play()
      vi.advanceTimersByTime(stepMs('start') + at('runup') + 100)
      expect(player.index).toBe(1)
      expect(phaseOf(stage)).toBe('runup')
      player.pause()
      vi.advanceTimersByTime(60_000)
      expect(player.index).toBe(1)
      expect(phaseOf(stage)).toBe('runup')
      player.play()
      vi.advanceTimersByTime(at('shot') - at('runup') - 100)
      expect(phaseOf(stage)).toBe('shot')
      // The rest of the kick, then the next one.
      vi.advanceTimersByTime(stepMs('kick', false, true) - at('shot') - 1)
      expect(player.index).toBe(1)
      vi.advanceTimersByTime(1)
      expect(player.index).toBe(2)
      // A new speed, at once.
      player.setSpeed(2)
      vi.advanceTimersByTime(stepMs('kick') / 2)
      expect(player.index).toBe(3)
      player.destroy()
    })

    it('the player steps a kick at a time, the words of what comes later shown as it happens', () => {
      const { node, player } = matchView(plain)
      const root = node.querySelector<HTMLElement>('.ui-replay')!
      player.next()
      expect(player.index).toBe(1)
      // The first kick: no walk, the two are at their places already.
      expect(root.dataset.pgPhase).toBe('ready')
      const later = [...root.querySelectorAll<HTMLElement>('.ui-replay__caption .pg-cap-later')].map((n) => n.dataset.after)
      expect(later).toEqual(['shot', 'shot', 'dive', 'dive', 'dive', 'dive', 'result', 'result'])
      vi.advanceTimersByTime(stepMs('kick'))
      expect(root.dataset.pgPhase).toBe('result')
      // The next kick is one press away; the timeline and Home jump to the end of a kick.
      player.next()
      expect(player.index).toBe(2)
      player.goTo(4)
      expect(root.hasAttribute('data-pg-phase')).toBe(false)
      player.destroy()
    })

    it('plays a whole match kick by kick, each as long as its phases, the players coming on first', () => {
      const { node, player } = matchView(plain)
      const stage = node.querySelector<HTMLElement>('.ui-replay > .ui-replay__stage')!
      player.play()
      expect(phaseOf(stage)).toBe('walk')
      vi.advanceTimersByTime(stepMs('start') - 1)
      expect(player.index).toBe(0)
      vi.advanceTimersByTime(1)
      expect(player.index).toBe(1)
      vi.advanceTimersByTime(stepMs('kick'))
      expect(player.index).toBe(2)
      player.destroy()
    })
  })

  it('keeps everything laid over the picture out of the flow, so no phase changes its height (shootout.css)', () => {
    const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../../src/components/playground/shootout.css'), 'utf8')
    for (const cls of ['pg-banner', 'pg-extra', 'pg-result']) expect(css, cls).toMatch(new RegExp(`\\.match-view \\.${cls} \\{[^}]*position: absolute`))
    expect(css).toMatch(/\.pg-cue:not\(:empty\) \{[^}]*position: absolute/)
    // The caption's later words are hidden, not taken out; the players' bubbles are laid over the picture.
    expect(css).toMatch(/\.pg-cap-later[^{]*\{\s*visibility: hidden/)
    expect(css).toMatch(/\.match-view \.pg-said \{[^}]*position: absolute/)
    expect(css).toMatch(/\.match-view \.pg-said \.ui-bubble \{[^}]*position: absolute/)
  })

  it('a match’s view: the heading and the shared replay player, a step a kick', () => {
    const { node, player } = matchView(draw)
    expect(text(node.querySelector('.match-meta')!)).toBe('12 月 3 日 周四 · 第 2 场')
    expect([...node.querySelectorAll('.match-title .pg-who .ui-student-name__name')].map(text)).toEqual(['莉莉家的豆豆', '陪练'])
    // The sparring partner has no number.
    expect([...node.querySelectorAll('.match-title .ui-student-name__number')].map(text)).toEqual(['#0034'])
    expect(node.querySelector('.ui-replay')).not.toBeNull()
    expect(text(node.querySelector('.ui-replay__count')!)).toBe(`1 / ${draw.kicks.length + 2}`)
    player.goTo(99)
    expect(text(node.querySelector('.ui-replay__caption')!)).toContain('踢满 10 轮罚球还是 10:10，平局')
    expect(text(node.querySelector('.pg-end-title')!)).toBe('平局')
    player.destroy()
  })

  it('lays the replay’s words out for the eye: the round, the names in bold with their numbers, where to, in or saved', () => {
    const { node, player } = matchView(plain)
    player.goTo(1)
    const caption = node.querySelector('.ui-replay__caption')!
    const seen = caption.querySelector('.ui-replay__caption-seen')!
    expect(seen.getAttribute('aria-hidden')).toBe('true')
    expect(text(seen.querySelector('.pg-cap-round')!)).toBe('第 1 轮罚球')
    expect([...seen.querySelectorAll('.pg-who')].map((n) => [n.tagName, n.querySelector('.ui-student-name__name')!.textContent])).toEqual([
      ['STRONG', '阿杰家的小鱼'],
      ['STRONG', '莉莉家的豆豆'],
    ])
    expect([...seen.querySelectorAll('.pg-who .ui-student-name__number')].map((n) => n.textContent)).toEqual(['#0012', '#0034'])
    expect([...seen.querySelectorAll('.pg-dir')].map((n) => n.textContent)).toEqual(['左边', '右边'])
    expect(seen.querySelector('.ui-badge[data-tone="live"]')!.textContent).toBe('进了')
    // Screen readers hear the whole sentence, the score too.
    expect(caption.querySelector(':scope > .sr-only')!.textContent).toBe(shootoutFrames(plain)[1].label)
    player.goTo(99)
    expect(text(caption.querySelector('.ui-replay__caption-seen')!)).toBe('比赛结束：阿杰家的小鱼#0012赢，3:2')
    expect(caption.querySelector('.ui-replay__caption-seen .pg-who .ui-student-name__name')!.textContent).toBe('阿杰家的小鱼')
    player.destroy()
  })
})

describe('the page', () => {
  let answers: ((r: Response) => void)[]
  let asked: string[]

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    vi.setSystemTime(new Date('2026-12-05T04:00:00Z'))
    answers = []
    asked = []
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        asked.push(url)
        return new Promise<Response>((r) => answers.push(r))
      }),
    )
    history.replaceState(null, '', '/football/')
    // As PlaygroundBoard.astro renders it.
    document.body.innerHTML = `<div data-playground-page>
      <div data-list>
        <nav data-day-bar><span data-step="-1"></span><p><span data-day-label></span></p><span data-step="1"></span><div data-days></div></nav>
        <div data-body></div>
      </div>
      <section data-match-view hidden><a data-back href="/football/">回到比赛列表</a><div data-match></div></section>
    </div>`
    const swap = (sel: string, label: string) => {
      const b = button({ label, iconOnly: true, ariaLabel: label })
      b.dataset.step = sel
      document.querySelector(`[data-step="${sel}"]`)!.replaceWith(b)
    }
    swap('-1', '前一个比赛日')
    swap('1', '后一个比赛日')
    document.querySelector('[data-body]')!.append(skeleton(resultsShapes()))
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })
  const q = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s)!

  it('reads the latest day, shows it, and steps to the day before', async () => {
    mountPlaygroundPage()
    expect(asked[0]).toMatch(/\/v1\/clubs\/football\/results$/)
    expect(q('[data-body] .ui-skeleton')).not.toBeNull()
    answers.shift()!(ok(day))
    await vi.runAllTimersAsync()
    expect(q('[data-body] .ui-skeleton')).toBeNull()
    expect(q('[data-day-label]').textContent).toBe('12 月 3 日 周四')
    expect(q('[data-day-bar]').hidden).toBe(false)
    expect(q('[data-days] [aria-checked="true"]').getAttribute('data-value')).toBe('2026-12-03')
    // Nothing after today's latest.
    expect(q<HTMLButtonElement>('[data-step="1"]').disabled).toBe(true)
    q<HTMLButtonElement>('[data-step="-1"]').click()
    expect(asked[1]).toMatch(/\?date=2026-12-01$/)
    expect(location.search).toBe('?date=2026-12-01')
  })

  it('opens a match in the page, and the back button returns to the list', async () => {
    mountPlaygroundPage()
    answers.shift()!(ok(day))
    await vi.runAllTimersAsync()
    q<HTMLAnchorElement>('a[data-match="102"]').click()
    expect(location.search).toBe('?date=2026-12-03&match=102')
    expect(q('[data-match-view]').hidden).toBe(false)
    expect(q('[data-list]').hidden).toBe(true)
    expect(q('[data-match] .ui-replay')).not.toBeNull()
    expect(document.activeElement?.classList.contains('match-title')).toBe(true)
    q<HTMLAnchorElement>('[data-back]').click()
    // history.back() in the real browser; here the popstate it brings.
    history.replaceState(null, '', '/football/?date=2026-12-03')
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(q('[data-match-view]').hidden).toBe(true)
    expect(q('[data-list]').hidden).toBe(false)
    expect(document.activeElement?.getAttribute('data-match')).toBe('102')
  })

  it('opens the match in the address straight away', async () => {
    history.replaceState(null, '', '/football/?date=2026-12-03&match=103')
    mountPlaygroundPage()
    expect(asked[0]).toMatch(/\?date=2026-12-03$/)
    answers.shift()!(ok(day))
    await vi.runAllTimersAsync()
    expect(q('[data-match-view]').hidden).toBe(false)
    // It plays by itself, and stops at the end.
    expect(q('[data-match] .ui-replay').dataset.state).toBe('ended')
    expect(q('[data-match] .ui-replay__caption').textContent).toContain('平局')
  })

  it('a day not played yet: the sentence, and the day bar stays to pick another', async () => {
    // The new address says 404; the old one is gone, and in a browser its 404 fails without the cross-origin headers.
    const notFound = () => new Response(JSON.stringify({ error: { code: 'not_found' } }), { status: 404 })
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => (url.includes('/v1/activities/') ? Promise.reject(new TypeError('Failed to fetch')) : Promise.resolve(notFound()))),
    )
    history.replaceState(null, '', '/football/?date=2026-12-03')
    mountPlaygroundPage()
    await vi.runAllTimersAsync()
    expect(q('[data-body]').textContent).toBe('这一天没有比赛。比赛在每周二、周四晚上 9 点。')
    expect(q('[data-day-bar]').hidden).toBe(false)
    expect(q('[data-day-label]').textContent).toBe('12 月 3 日 周四')
    expect(q('[data-days] [aria-checked="true"]').getAttribute('data-value')).toBe('2026-12-03')
  })

  it('a day asked that cannot be read: the sentence, and the day bar stays', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))))
    history.replaceState(null, '', '/football/?date=2026-12-03')
    mountPlaygroundPage()
    await vi.runAllTimersAsync()
    expect(q('[data-body]').textContent).toContain('暂时读不到足球社的比赛')
    expect(q('[data-day-bar]').hidden).toBe(false)
  })

  it('nothing played yet: the sentence, no day bar', async () => {
    mountPlaygroundPage()
    answers.shift()!(ok({ date: null, standings: [], matches: [] }))
    await vi.runAllTimersAsync()
    expect(q('[data-body]').textContent).toBe('还没有比赛，第一场在周二或周四晚上 9 点。')
    expect(q('[data-day-bar]').hidden).toBe(true)
  })

  it('closed: says so', async () => {
    mountPlaygroundPage()
    answers.shift()!(new Response(JSON.stringify({ error: { code: 'club_closed' } }), { status: 503 }))
    await vi.runAllTimersAsync()
    expect(q('[data-body]').textContent).toContain('足球社暂时关闭')
    expect(q('[data-day-bar]').hidden).toBe(true)
  })
})
