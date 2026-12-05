import { describe, expect, it } from 'vitest'
import { COMMENTARY_KINDS, commentary, commentaryKind, commentaryProblems, LINES, type CommentaryTable } from '../../../src/lib/playground/commentary'
import table from '../../../src/config/commentary.json'
import type { AB, KickSource, PenaltyKick, Side } from '../../../src/lib/playground/playground'
import { shootoutFrames } from '../../../src/lib/playground/shootout'
import { draw, fish, sparring } from './fixtures'

const L1: KickSource = { list: 1 }

/** A kick: in (by default) to the right, the keeper to the left, both by their lists. */
function k(round: number, shooter: AB, o: { shot?: Side; dive?: Side; goal?: boolean; shotBy?: KickSource | null; diveBy?: KickSource | null } = {}): PenaltyKick {
  const shot = o.shot ?? 'R'
  const dive = o.dive ?? (o.goal === false ? shot : 'L')
  return { round, shooter, shot, dive, goal: o.goal ?? true, shotBy: o.shotBy === undefined ? L1 : o.shotBy, diveBy: o.diveBy === undefined ? L1 : o.diveBy }
}

/** Rounds 1 to `n`, every kick in, then `more`. */
const after = (n: number, ...more: PenaltyKick[]): PenaltyKick[] => {
  const out: PenaltyKick[] = []
  for (let r = 1; r <= n; r++) for (const s of r % 2 ? (['a', 'b'] as const) : (['b', 'a'] as const)) out.push(k(r, s, { shot: r % 2 ? 'R' : 'L', dive: r % 2 ? 'L' : 'R' }))
  return [...out, ...more]
}

const kind = (kicks: PenaltyKick[], i = kicks.length - 1, sp?: Partial<Record<AB, boolean>>) => commentaryKind(kicks, i, { sparring: sp })

describe('the commentary: each kind', () => {
  it('故技重施: the shooter’s rule chose the shot again, or the keeper’s the dive', () => {
    const kicks = [k(1, 'a', { shotBy: { rule: 2 } }), k(1, 'b'), k(2, 'b'), k(2, 'a', { shot: 'L', dive: 'R', shotBy: { rule: 2 } })]
    expect(kind(kicks)).toBe('repeat')
    const dives = [k(1, 'a', { diveBy: { rule: 1 } }), k(1, 'b'), k(2, 'b'), k(2, 'a', { shot: 'L', dive: 'R', diveBy: { rule: 1 } })]
    expect(kind(dives)).toBe('repeat')
    expect(LINES.repeat()).toContain('故技重施！')
  })

  it('not 故技重施: another rule, the other side’s rule of that number, the shooter’s shot rule as a keeper, or the list', () => {
    expect(kind([k(1, 'a', { shotBy: { rule: 1 } }), k(1, 'b'), k(2, 'b'), k(2, 'a', { shot: 'L', dive: 'R', shotBy: { rule: 2 } })])).not.toBe('repeat')
    expect(kind([k(1, 'a', { shotBy: { rule: 1 } }), k(1, 'b', { shot: 'L', dive: 'R', shotBy: { rule: 1 } })])).not.toBe('repeat')
    // a shot by its rule 1, then kept by its rule 2: two rules, each the first time.
    expect(kind([k(1, 'a', { shotBy: { rule: 1 } }), k(1, 'b', { shot: 'L', dive: 'R', diveBy: { rule: 2 } })])).not.toBe('repeat')
    expect(kind([k(1, 'a'), k(1, 'b'), k(2, 'b'), k(2, 'a', { shot: 'L', dive: 'R' })])).toBeNull()
  })

  it('中门一脚: a shot down the middle, in or saved; not one to a side', () => {
    expect(kind([k(1, 'a', { shot: 'M' })])).toBe('middle')
    expect(LINES.middle.goal()).toContain(commentary([k(1, 'a', { shot: 'M' })], 0))
    expect(LINES.middle.saved()).toContain(commentary([k(1, 'a', { shot: 'M', dive: 'L', goal: false })], 0))
    expect(kind([k(1, 'a', { shot: 'L', dive: 'R' })])).toBeNull()
  })

  it('都选了中路: both down the middle, in or saved by luck (half and half by the school’s rules), said before 中门一脚', () => {
    const inMiddle = [k(1, 'a', { shot: 'M', dive: 'M', goal: true })]
    expect(kind(inMiddle)).toBe('bothMiddle')
    expect(LINES.bothMiddle.goal()).toContain(commentary(inMiddle, 0))
    const savedMiddle = [k(1, 'a', { shot: 'M', dive: 'M', goal: false })]
    expect(kind(savedMiddle)).toBe('bothMiddle')
    expect(LINES.bothMiddle.saved()).toContain(commentary(savedMiddle, 0))
    // Each says it was both the middle, and in or saved.
    for (const line of LINES.bothMiddle.goal()) expect(line).toMatch(/中路.*进/)
    for (const line of LINES.bothMiddle.saved()) expect(line).toMatch(/中路.*(扑住|守住)/)
    // Picked by the match, the same each time.
    expect(new Set([0, 1, 2].map((seed) => commentary(inMiddle, 0, { seed })))).toEqual(new Set(LINES.bothMiddle.goal()))
    // The match's last kick that settled it still says so first.
    expect(kind(after(5, k(6, 'a', { goal: false }), k(6, 'b', { shot: 'M', dive: 'M' })))).toBe('decider')
  })

  it('同样的招式骗不了我第二次: saved on the side this shooter last scored on', () => {
    const kicks = [k(1, 'a', { shot: 'L', dive: 'R' }), k(1, 'b'), k(2, 'b'), k(2, 'a', { shot: 'L', goal: false })]
    expect(kind(kicks)).toBe('notTwice')
    expect(LINES.notTwice()[0]).toBe('同样的招式骗不了我第二次！')
  })

  it('not that: the shooter last scored on the other side, the other side scored there, or it went in', () => {
    // Scored left, then right: the last one was right.
    expect(kind([k(1, 'a', { shot: 'L', dive: 'R' }), k(1, 'b'), k(2, 'b'), k(2, 'a', { shot: 'R', dive: 'L' }), k(3, 'a', { shot: 'L', goal: false })])).not.toBe('notTwice')
    expect(kind([k(1, 'a', { shot: 'R', dive: 'L' }), k(1, 'b', { shot: 'L', dive: 'R' }), k(2, 'b'), k(2, 'a', { shot: 'L', goal: false })])).not.toBe('notTwice')
    expect(kind([k(1, 'a', { shot: 'L', dive: 'R' }), k(1, 'b'), k(2, 'b'), k(2, 'a', { shot: 'L', dive: 'R' })])).not.toBe('notTwice')
  })

  it('进入加赛: the first kick of round 6 only', () => {
    const kicks = after(5, k(6, 'a', { shot: 'L', dive: 'R' }), k(6, 'b', { shot: 'L', dive: 'R' }), k(7, 'b', { shot: 'L', goal: false }))
    expect(kind(kicks, 10)).toBe('extra')
    expect(kind(kicks, 11)).not.toBe('extra')
    expect(kind(after(4, k(5, 'a', { shot: 'L', dive: 'R' })))).not.toBe('extra')
  })

  it('一锤定音 and 关键一扑: the last kick, and it settled the match', () => {
    // 5:5 after five, a scores in round 6, b is saved: the save settles it.
    const saved = after(5, k(6, 'a', { shot: 'L', dive: 'R' }), k(6, 'b', { shot: 'L', dive: 'R', goal: false }))
    expect(kind(saved)).toBe('decider')
    expect(LINES.decider.saved()).toContain(commentary(saved, saved.length - 1))
    // a saved in round 6, b scores: the goal settles it.
    const goal = after(5, k(6, 'a', { goal: false }), k(6, 'b', { shot: 'L', dive: 'R' }))
    expect(kind(goal)).toBe('decider')
    expect(LINES.decider.goal()).toContain(commentary(goal, goal.length - 1))
  })

  it('not that: a last kick that did not change who won, or a match level at the end', () => {
    // 4:2 before b's last: in or not, a has won.
    const two = [...after(2), k(3, 'a', { shot: 'L', dive: 'R' }), k(3, 'b', { goal: false }), k(4, 'b', { goal: false }), k(4, 'a', { shot: 'L', dive: 'R' })]
    expect(kind(two)).not.toBe('decider')
    expect(kind(after(10))).not.toBe('decider')
  })

  it('a draw’s last kick: its own line, never 绝杀 or 定了胜负; only the last kick, and only in a draw', () => {
    const level = after(10)
    const last = level.length - 1
    expect(commentaryKind(level, last, { draw: true })).toBe('draw')
    for (let seed = 0; seed < 3; seed++) {
      const line = commentary(level, last, { draw: true, seed })!
      expect(LINES.draw()).toContain(line)
      expect(line).not.toMatch(/绝杀|决胜|定音|胜负|赢/)
    }
    expect(commentaryKind(level, last - 1, { draw: true })).not.toBe('draw')
    expect(commentaryKind(level, last)).not.toBe('draw')
    // Both saved in the tenth, still level: the same.
    expect(commentaryKind([...after(9), k(10, 'b', { goal: false }), k(10, 'a', { goal: false })], 19, { draw: true })).toBe('draw')
    // In a replay: a draw's last kick says it.
    const frames = shootoutFrames(draw)
    expect(LINES.draw()).toContain(frames.at(-2)!.commentary)
  })

  it('连扑: the keeper’s second save in a row; 一扑还一扑: a save straight after the other side’s', () => {
    expect(kind([k(1, 'a', { goal: false }), k(1, 'b', { shot: 'L', goal: false })])).toBe('bothSaved')
    const wall = [k(1, 'a', { goal: false }), k(1, 'b'), k(2, 'b'), k(2, 'a', { shot: 'L', goal: false })]
    expect(kind(wall)).toBe('wall')
    expect(commentary(wall, 3, { seed: 2 })).toBe('门将连续二次扑出！')
    // Not after a goal.
    expect(kind([k(1, 'a'), k(1, 'b', { shot: 'L', goal: false })])).toBeNull()
  })

  it('连进: the shooter’s third goal in a row, not the second', () => {
    const kicks = after(3)
    expect(kind(kicks, 3)).toBeNull()
    expect(kind(kicks, 4)).toBe('streak')
    expect(commentary(kicks, 4, { seed: 2 })).toBe('连进三球！')
  })

  it('a rule at work for the first time: the shooter’s, else the keeper’s, with its number', () => {
    expect(kind([k(1, 'a', { shotBy: { rule: 2 } })])).toBe('ruleFirst')
    expect(commentary([k(1, 'a', { shotBy: { rule: 2 } })], 0, { seed: 1 })).toBe('按第二条规则射门')
    expect(commentary([k(1, 'a', { diveBy: { rule: 3 } })], 0, { seed: 1 })).toBe('按第三条规则扑救')
  })

  it('the sparring partner shooting by its list; not a student by theirs', () => {
    expect(kind([k(1, 'a')], 0, { a: true })).toBe('sparring')
    expect(kind([k(1, 'a')], 0, { b: true })).toBeNull()
  })
})

describe('the commentary: one line, the same each time', () => {
  it('only the first kind that applies: the decider over the middle, the extra rounds over the rest, 骗不了 over 故技重施, 故技重施 over the middle', () => {
    expect(kind(after(5, k(6, 'a', { goal: false }), k(6, 'b', { shot: 'M', dive: 'L' })))).toBe('decider')
    expect(kind(after(5, k(6, 'a', { shot: 'M', dive: 'L' })))).toBe('extra')
    const both = [k(1, 'a', { shot: 'L', dive: 'R', diveBy: { rule: 1 } }), k(1, 'b'), k(2, 'b', { diveBy: { rule: 1 } }), k(2, 'a', { shot: 'L', goal: false, diveBy: { rule: 1 } })]
    expect(kind(both)).toBe('notTwice')
    expect(kind([k(1, 'a', { shotBy: { rule: 1 } }), k(1, 'b'), k(2, 'b'), k(2, 'a', { shot: 'M', shotBy: { rule: 1 } })])).toBe('repeat')
  })

  it('picks a way of saying it by the match and the kick: the same each time, another for another match', () => {
    const kicks = [k(1, 'a', { shot: 'M' })]
    expect(commentary(kicks, 0, { seed: 7 })).toBe(commentary(kicks, 0, { seed: 7 }))
    const all = new Set([0, 1, 2].map((seed) => commentary(kicks, 0, { seed })))
    expect(all.size).toBe(3)
    expect(commentary(kicks, 0, { seed: -1 })).not.toBeNull()
  })

  it('without the sources (null), only the lines that do not need them', () => {
    const none = { shotBy: null, diveBy: null }
    // Rules and the sparring partner's list: unknown, so nothing.
    expect(kind([k(1, 'a', { shotBy: { rule: 1 } }), k(1, 'b'), k(2, 'b'), k(2, 'a', { shot: 'L', dive: 'R', ...none })])).toBeNull()
    expect(kind([k(1, 'a', none)], 0, { a: true })).toBeNull()
    // The middle, the extra rounds, the decider, 骗不了: as usual.
    expect(kind([k(1, 'a', { shot: 'M', ...none })])).toBe('middle')
    expect(kind(after(5, k(6, 'a', none)))).toBe('extra')
    expect(kind(after(5, k(6, 'a', { goal: false, ...none }), k(6, 'b', { shot: 'L', dive: 'R', ...none })))).toBe('decider')
    expect(kind([k(1, 'a', { shot: 'L', dive: 'R', ...none }), k(1, 'b', none), k(2, 'b', none), k(2, 'a', { shot: 'L', goal: false, ...none })])).toBe('notTwice')
  })

  it('every line is short and kind, and none says 突然死亡', () => {
    const lines = [
      ...LINES.decider.goal(),
      ...LINES.decider.saved(),
      ...LINES.extra(),
      ...LINES.notTwice(),
      ...LINES.repeat(),
      ...LINES.middle.goal(),
      ...LINES.middle.saved(),
      ...LINES.wall(3),
      ...LINES.bothSaved(),
      ...LINES.streak(4),
      ...LINES.ruleFirst.shot(2),
      ...LINES.ruleFirst.dive(2),
      ...LINES.sparring(),
    ]
    for (const line of lines) {
      expect([...line.replace(/[！，]/g, '')].length).toBeLessThanOrEqual(12)
      expect(line).not.toMatch(/突然死亡/)
    }
  })

  it('goes into the replay: each kick’s step has its line, and its sentence ends with it; the first and last steps have none', () => {
    const kicks = [k(1, 'a', { shot: 'M' }), k(1, 'b'), k(2, 'b', { goal: false }), k(2, 'a', { shot: 'L', dive: 'R' })]
    const m = { id: 9, date: '2026-12-03', round: 1, a: fish, b: sparring, goalsA: 2, goalsB: 1, winner: 'a' as const, decidedBy: 'kicks' as const, kicks }
    const frames = shootoutFrames(m)
    expect(frames[0].commentary).toBeNull()
    expect(frames.at(-1)!.commentary).toBeNull()
    expect(frames[1].commentary).toBe(commentary(kicks, 0, { seed: 9 }))
    expect(frames[1].label.endsWith(frames[1].commentary!)).toBe(true)
    // The sparring partner (b) shooting by its list.
    expect(LINES.sparring()).toContain(frames[2].commentary)
    expect(frames[2].label).toMatch(/。$/)
  })
})

/*
 * The lines live in src/config/commentary.json: each problem in it named by its kind, list and line, so whoever edits
 * it knows what to fix.
 */
describe('the commentary’s lines (config/commentary.json)', () => {
  const copy = (): CommentaryTable => JSON.parse(JSON.stringify(table))
  const entry = (t: CommentaryTable, kind: string) => t.kinds.find((e) => e.kind === kind)!

  it('has every kind, in the order they are tried, each with a sentence on when and at least one line in each list', () => {
    expect(commentaryProblems(table as CommentaryTable)).toEqual([])
    expect((table as CommentaryTable).kinds.map((e) => e.kind)).toEqual(COMMENTARY_KINDS.map((k) => k.kind))
    expect(Array.isArray((table as Record<string, unknown>)['_说明'])).toBe(true)
  })

  it('names a missing, unknown or doubled kind, and the order when it is not the order they are tried', () => {
    const t = copy()
    t.kinds = t.kinds.filter((e) => e.kind !== 'bothMiddle')
    expect(commentaryProblems(t)).toContain('bothMiddle：缺少这一类')
    const u = copy()
    u.kinds.push({ kind: 'oops', when: '?', lines: ['x'] })
    expect(commentaryProblems(u)).toContain('oops：不认识这一类')
    const v = copy()
    v.kinds.push(entry(v, 'wall'))
    expect(commentaryProblems(v)).toContain('wall：出现了不止一次')
    const w = copy()
    w.kinds.reverse()
    expect(commentaryProblems(w).join()).toMatch(/^kinds：顺序/)
  })

  it('names an empty list, an empty line, a missing sentence on when and a list the kind does not have', () => {
    const t = copy()
    entry(t, 'draw').lines = []
    entry(t, 'middle').saved = ['中门一脚，门将稳住了', '  ']
    entry(t, 'extra').when = ''
    entry(t, 'sparring').goal = ['进了']
    delete entry(t, 'decider').saved
    expect(commentaryProblems(t)).toEqual(
      expect.arrayContaining([
        'draw.lines：至少要有 1 句',
        'middle.saved 第 2 句：不能是空的',
        'extra.when：要写一句什么时候说',
        'sparring.goal：这一类只用 lines',
        'decider.saved：至少要有 1 句',
      ]),
    )
  })

  it('allows {n} alone, in every line of the kinds that say a count or a rule’s number, and in none of the others', () => {
    const t = copy()
    entry(t, 'wall').lines = ['连扑{n}球！', '又扑出来了']
    entry(t, 'repeat').lines = ['故技重施{n}！']
    entry(t, 'streak').lines = ['连进{count}球{n}']
    expect(commentaryProblems(t)).toEqual([
      'repeat.lines 第 1 句：这一类不能有 {n}',
      'wall.lines 第 2 句：这一类每句都要有 {n}',
      'streak.lines 第 1 句：只能用 {n} 这一个占位符，不能用 {count}',
    ])
    for (const k of COMMENTARY_KINDS) expect(k.n).toBe(['wall', 'streak', 'ruleFirst'].includes(k.kind))
  })

  it('says {n} as 二 to 十, then figures, and picks a line by the match and the kick, the same each time', () => {
    expect(LINES.wall(2)[0]).toBe('连扑二球！')
    expect(LINES.streak(10)[1]).toBe('十连中，手感真好！')
    expect(LINES.ruleFirst.shot(12)[0]).toBe('第12条规则生效！')
    const kicks = [k(1, 'a', { shot: 'M' })]
    const said = [0, 1, 2, 3].map((seed) => commentary(kicks, 0, { seed }))
    expect(said).toEqual([0, 1, 2, 3].map((seed) => commentary(kicks, 0, { seed })))
    expect(said[3]).toBe(said[0])
  })
})
