import { describe, expect, it } from 'vitest'
import { commentaryProblems, kickLines, LINE_GROUPS, linesOf, MAX_LINE, type CommentaryTable, type LineGroup } from '../../../src/lib/playground/commentary'
import table from '../../../src/config/commentary.json'
import type { AB, KickSource, PenaltyKick, Side } from '../../../src/lib/playground/playground'
import { shootoutFrames } from '../../../src/lib/playground/shootout'
import { draw, fish, sparring } from './fixtures'

const L1: KickSource = { list: 1 }

/** A kick: in (by default) to the right, the keeper to the left, both by their lists. */
function k(round: number, shooter: AB, o: { shot?: Side; dive?: Side; goal?: boolean } = {}): PenaltyKick {
  const shot = o.shot ?? 'R'
  const dive = o.dive ?? (o.goal === false ? shot : 'L')
  return { round, shooter, shot, dive, goal: o.goal ?? true, shotBy: L1, diveBy: L1 }
}

/** Rounds 1 to `n`, every kick in, then `more`. */
const after = (n: number, ...more: PenaltyKick[]): PenaltyKick[] => {
  const out: PenaltyKick[] = []
  for (let r = 1; r <= n; r++) for (const s of r % 2 ? (['a', 'b'] as const) : (['b', 'a'] as const)) out.push(k(r, s, { shot: r % 2 ? 'R' : 'L', dive: r % 2 ? 'L' : 'R' }))
  return [...out, ...more]
}

const last = (kicks: PenaltyKick[]) => kicks.length - 1
const result = (kicks: PenaltyKick[], i = last(kicks), o: { seed?: number; draw?: boolean } = {}) => kickLines(kicks, i, o).result
const ready = (kicks: PenaltyKick[], i = last(kicks), o: { seed?: number } = {}) => kickLines(kicks, i, o).ready

describe('what the players say: who and which group', () => {
  it('getting ready: the one shooting or the keeper, by turns; the first kick of the extra rounds, the one shooting', () => {
    const kicks = after(2)
    const said = kicks.map((_, i) => ready(kicks, i))
    expect(said.map((s) => s.who)).toEqual(['shooter', 'keeper', 'shooter', 'keeper'])
    expect(said.map((s) => s.group)).toEqual(['shooter.ready', 'keeper.ready', 'shooter.ready', 'keeper.ready'])
    // Another match, the other way round.
    expect(ready(kicks, 0, { seed: 1 }).who).toBe('keeper')
    const extra = after(5, k(6, 'a'), k(6, 'b'))
    expect(ready(extra, 10)).toMatchObject({ who: 'shooter', group: 'extra.ready' })
    expect(ready(extra, 11).group).not.toBe('extra.ready')
  })

  it('the result: mostly the one who won the kick, now and then the one who lost it', () => {
    const goal = [k(1, 'a')]
    const saved = [k(1, 'a', { goal: false })]
    const groups = (kicks: PenaltyKick[]) => [0, 1, 2].map((seed) => result(kicks, 0, { seed })).map((s) => `${s.who} ${s.group}`)
    expect(groups(goal)).toEqual(['shooter shooter.goal', 'shooter shooter.goal', 'keeper keeper.conceded'])
    expect(groups(saved)).toEqual(['keeper keeper.saved', 'keeper keeper.saved', 'shooter shooter.saved'])
  })

  it('both down the middle (in or saved by luck): the one who won the kick says so', () => {
    expect(result([k(1, 'a', { shot: 'M', dive: 'M', goal: true })])).toMatchObject({ who: 'shooter', group: 'bothMiddle.goal' })
    expect(result([k(1, 'a', { shot: 'M', dive: 'M', goal: false })])).toMatchObject({ who: 'keeper', group: 'bothMiddle.saved' })
    // A shot down the middle and a dive to a side: as any kick.
    expect(result([k(1, 'a', { shot: 'M', dive: 'L' })], 0, { seed: 0 }).group).toBe('shooter.goal')
  })

  it('the last kick that settled the match: the shooter after a goal that won it, the keeper after a save that did', () => {
    const saved = after(5, k(6, 'a', { shot: 'L', dive: 'R' }), k(6, 'b', { shot: 'L', dive: 'R', goal: false }))
    expect(result(saved)).toMatchObject({ who: 'keeper', group: 'decider.saved' })
    const goal = after(5, k(6, 'a', { goal: false }), k(6, 'b', { shot: 'L', dive: 'R' }))
    expect(result(goal)).toMatchObject({ who: 'shooter', group: 'decider.goal' })
    // Over both down the middle.
    expect(result(after(5, k(6, 'a', { goal: false }), k(6, 'b', { shot: 'M', dive: 'M' }))).group).toBe('decider.goal')
  })

  it('not that: a last kick that did not change who won, or a match level at the end', () => {
    const two = [...after(2), k(3, 'a', { shot: 'L', dive: 'R' }), k(3, 'b', { goal: false }), k(4, 'b', { goal: false }), k(4, 'a', { shot: 'L', dive: 'R' })]
    expect(result(two).group).not.toMatch(/^decider/)
    expect(result(after(10)).group).not.toMatch(/^decider/)
  })

  it('a draw’s last kick: its own lines, never that someone won; only the last kick, and only in a draw', () => {
    const level = after(10)
    expect(result(level, last(level), { draw: true }).group).toBe('draw')
    for (const line of linesOf('draw')) expect(line).not.toMatch(/赢|胜/)
    expect(result(level, last(level) - 1, { draw: true }).group).not.toBe('draw')
    expect(result(level, last(level)).group).not.toBe('draw')
    // In a replay.
    expect(shootoutFrames(draw).at(-2)!.said!.result.group).toBe('draw')
  })

  it('in a row: the shooter’s third goal (or more), the keeper’s second save (or more), with how many', () => {
    const kicks = after(3)
    expect(result(kicks, 3).group).not.toBe('streak')
    expect(result(kicks, 4)).toMatchObject({ who: 'shooter', group: 'streak' })
    expect(linesOf('streak', 3)).toContain(result(kicks, 4).text)
    const wall = [k(1, 'a', { goal: false }), k(1, 'b'), k(2, 'b'), k(2, 'a', { shot: 'L', goal: false })]
    expect(result(wall, 0).group).not.toBe('wall')
    expect(result(wall)).toMatchObject({ who: 'keeper', group: 'wall' })
    // Two said 两, then 三 to 十, then figures.
    expect(linesOf('wall', 2)[0]).toBe('连扑两个了！')
    expect(linesOf('streak', 3)[0]).toBe('连进三个了！')
    expect(linesOf('streak', 12)[0]).toBe('连进12个了！')
  })
})

describe('what the players say: one line each time, the same each time', () => {
  it('picks a line of the group by the match and the kick: the same each time, another for another match', () => {
    const kicks = [k(1, 'a')]
    expect(kickLines(kicks, 0, { seed: 7 })).toEqual(kickLines(kicks, 0, { seed: 7 }))
    const readies = new Set([0, 2, 4, 6, 8].map((seed) => ready(kicks, 0, { seed }).text))
    expect(readies.size).toBeGreaterThan(1)
    for (const text of readies) expect(linesOf('shooter.ready')).toContain(text)
    expect(ready(kicks, 0, { seed: -1 }).text).not.toBe('')
  })

  it('every line is short, said by a student (not a commentator), and none says 突然死亡', () => {
    for (const g of LINE_GROUPS) {
      for (const line of linesOf(g.group, 3)) {
        expect([...line].length, line).toBeLessThanOrEqual(g.max)
        expect(line).not.toMatch(/突然死亡|门将|罚球的人|陪练/)
      }
    }
  })

  it('goes into the replay: each kick’s step has its two lines, kept out of the caption and its sentence', () => {
    const kicks = [k(1, 'a', { shot: 'M' }), k(1, 'b'), k(2, 'b', { goal: false }), k(2, 'a', { shot: 'L', dive: 'R' })]
    const m = { id: 9, date: '2026-12-03', round: 1, a: fish, b: sparring, goalsA: 2, goalsB: 1, winner: 'a' as const, decidedBy: 'kicks' as const, kicks }
    const frames = shootoutFrames(m)
    expect(frames[0].said).toBeNull()
    expect(frames.at(-1)!.said).toBeNull()
    expect(frames[1].said).toEqual(kickLines(kicks, 0, { seed: 9, draw: false }))
    for (const f of frames.slice(1, -1)) {
      expect(f.label).not.toContain(f.said!.ready.text)
      expect(f.label).not.toContain(f.said!.result.text)
      expect(f.label).toMatch(/。$/)
    }
  })
})

/*
 * The lines live in src/config/commentary.json: each problem in it named by its group and line, so whoever edits it
 * knows what to fix.
 */
describe('the players’ lines (config/commentary.json)', () => {
  const copy = (): CommentaryTable => JSON.parse(JSON.stringify(table))
  const entry = (t: CommentaryTable, group: LineGroup) => t.groups.find((e) => e.group === group)!

  it('has every group, each with a sentence on when and who and at least one line', () => {
    expect(commentaryProblems(table as CommentaryTable)).toEqual([])
    expect(new Set((table as CommentaryTable).groups.map((e) => e.group))).toEqual(new Set(LINE_GROUPS.map((g) => g.group)))
    expect(Array.isArray((table as Record<string, unknown>)['_说明'])).toBe(true)
  })

  it('names a missing, unknown or doubled group', () => {
    const t = copy()
    t.groups = t.groups.filter((e) => e.group !== 'bothMiddle.goal')
    expect(commentaryProblems(t)).toContain('bothMiddle.goal：缺少这一组')
    const u = copy()
    u.groups.push({ group: 'oops', when: '?', lines: ['x'] })
    expect(commentaryProblems(u)).toContain('oops：不认识这一组')
    const v = copy()
    v.groups.push(entry(v, 'wall'))
    expect(commentaryProblems(v)).toContain('wall：出现了不止一次')
    expect(commentaryProblems({} as CommentaryTable)).toEqual(['groups：没有找到台词分组'])
  })

  it('names an empty list, an empty line, a long line, a missing sentence on when and a key a group does not have', () => {
    const t = copy()
    entry(t, 'draw').lines = []
    entry(t, 'keeper.saved').lines = ['扑到了！', '  ']
    entry(t, 'shooter.goal').lines = ['进'.repeat(MAX_LINE + 1)]
    entry(t, 'keeper.ready').lines = ['扑'.repeat(19)]
    entry(t, 'extra.ready').when = ''
    ;(entry(t, 'keeper.ready') as Record<string, unknown>).goal = ['进了']
    expect(commentaryProblems(t)).toEqual(
      expect.arrayContaining([
        'draw.lines：至少要有 1 句',
        'keeper.saved 第 2 句：不能是空的',
        `shooter.goal 第 1 句：太长了，这一组最多 ${MAX_LINE} 个字`,
        'keeper.ready 第 1 句：太长了，这一组最多 18 个字',
        'extra.ready.when：要写一句什么时候、谁说',
        'keeper.ready.goal：每组只有 group、when、lines',
      ]),
    )
  })

  it('allows {n} alone, in the groups that say a count (where a line may also do without), and in none of the others', () => {
    const t = copy()
    entry(t, 'wall').lines = ['连扑{n}个了！', '又扑出来了']
    entry(t, 'shooter.goal').lines = ['进了{n}！']
    entry(t, 'streak').lines = ['连进{count}球{n}', '我已超神！']
    expect(commentaryProblems(t)).toEqual([
      'shooter.goal 第 1 句：这一组不能有 {n}（只有 streak、wall 可以用）',
      'streak 第 1 句：只能用 {n} 这一个占位符，不能用 {count}',
    ])
    for (const g of LINE_GROUPS) expect(g.n).toBe(['wall', 'streak'].includes(g.group))
  })
})
