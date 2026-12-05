// A line of commentary for each kick of a replay, shown in a strip under the picture (lib/playground/pitch.ts) and
// said after the kick's sentence to screen readers. Worked out from the match's kicks alone, by plain rules, so it can
// be tested apart from the page: `commentary(kicks, i)` is the line of kick `i`, or null when nothing is worth saying.
//
// The kinds, in the order they are tried (only the first that applies is said):
//
// 1. decider     the last kick, and it settled the match: a goal that won it, or a save that did.
// 2. draw        the last kick of a draw (`draw` in the options): the extra rounds are over and nobody won.
// 3. extra       the first kick of the extra rounds (round 6).
// 4. notTwice    a save on the side this shooter last scored on against this keeper.
// 5. repeat      a rule the shooter (or the keeper) used before chose this shot (or this dive) again.
// 6. bothMiddle  a shot down the middle and the keeper staying there: in or saved by luck, half and half by the
//                school's rules, so it is said, lest an in look like a mistake.
// 7. middle      a shot down the middle, in or saved.
// 8. wall        the keeper's second save (or more) in a row.
// 9. bothSaved   a save straight after the other side's kick was saved.
// 10. streak     the shooter's third goal (or more) in a row.
// 11. ruleFirst  a rule of the shooter (or the keeper) chose for the first time.
// 12. sparring   the sparring partner shooting by its list.
//
// Only `decider` says the match was won (绝杀, 定了胜负); a draw's last kick gets its own line.
//
// `repeat`, `ruleFirst` and `sparring` go by what chose a direction (`shotBy`, `diveBy`), skipped when the school
// cannot say (null); the others go by the kicks alone. Each kind has a few ways to say it, picked by the match and the
// kick, so a replay says the same each time it is watched. The ways of saying them are in config/commentary.json (its
// "_说明" says how to change them; `commentaryProblems()` checks it).
import table from '../../config/commentary.json'
import { REGULAR_ROUNDS, type AB, type KickSource, type PenaltyKick } from './playground'

export type CommentaryKind =
  | 'decider'
  | 'draw'
  | 'extra'
  | 'notTwice'
  | 'repeat'
  | 'bothMiddle'
  | 'middle'
  | 'wall'
  | 'bothSaved'
  | 'streak'
  | 'ruleFirst'
  | 'sparring'

export interface CommentaryOptions {
  /** Picks among the ways of saying it: the match's id. Default 0. */
  seed?: number
  /** Which sides are the school's sparring partner. */
  sparring?: Partial<Record<AB, boolean>>
  /** The match was a draw (no winner after the extra rounds). */
  draw?: boolean
}

/** A number as said in a line: 二 to 十, then figures. */
const said = (n: number): string => '零一二三四五六七八九十'[n] ?? String(n)

/* --- The lines, from config/commentary.json (words only; when each kind is said is decided here). --- */

/** The lists a kind's lines come in: by the result (`goal`, `saved`), by whose rule (`shot`, `dive`), or one (`lines`). */
type ListKey = 'goal' | 'saved' | 'lines' | 'shot' | 'dive'

/** Each kind, in the order they are tried: its lists, and whether its lines say a count or a rule's number ({n}). */
export const COMMENTARY_KINDS: readonly { kind: CommentaryKind; lists: readonly ListKey[]; n: boolean }[] = [
  { kind: 'decider', lists: ['goal', 'saved'], n: false },
  { kind: 'draw', lists: ['lines'], n: false },
  { kind: 'extra', lists: ['lines'], n: false },
  { kind: 'notTwice', lists: ['lines'], n: false },
  { kind: 'repeat', lists: ['lines'], n: false },
  { kind: 'bothMiddle', lists: ['goal', 'saved'], n: false },
  { kind: 'middle', lists: ['goal', 'saved'], n: false },
  { kind: 'wall', lists: ['lines'], n: true },
  { kind: 'bothSaved', lists: ['lines'], n: false },
  { kind: 'streak', lists: ['lines'], n: true },
  { kind: 'ruleFirst', lists: ['shot', 'dive'], n: true },
  { kind: 'sparring', lists: ['lines'], n: false },
]

/** What config/commentary.json holds. */
export interface CommentaryTable {
  kinds: ({ kind: string; when: string } & Partial<Record<ListKey, string[]>>)[]
}

/** What is wrong with a table of lines, each problem naming its kind, list and line; none when it is right. */
export function commentaryProblems(t: CommentaryTable): string[] {
  const problems: string[] = []
  const kinds = Array.isArray(t?.kinds) ? t.kinds : []
  if (!kinds.length) return ['kinds：没有找到台词列表']
  const order = kinds.map((e) => e?.kind)
  const expected = COMMENTARY_KINDS.map((k) => k.kind)
  for (const k of expected) if (!order.includes(k)) problems.push(`${k}：缺少这一类`)
  for (const k of order) if (!expected.includes(k as CommentaryKind)) problems.push(`${k}：不认识这一类`)
  for (const k of new Set(order)) if (order.filter((x) => x === k).length > 1) problems.push(`${k}：出现了不止一次`)
  if (!problems.length && order.join() !== expected.join()) problems.push(`kinds：顺序要和优先级一致：${expected.join('、')}`)
  for (const spec of COMMENTARY_KINDS) {
    const e = kinds.find((x) => x?.kind === spec.kind)
    if (!e) continue
    if (typeof e.when !== 'string' || !e.when.trim()) problems.push(`${spec.kind}.when：要写一句什么时候说`)
    for (const key of Object.keys(e)) {
      if (key !== 'kind' && key !== 'when' && !spec.lists.includes(key as ListKey)) problems.push(`${spec.kind}.${key}：这一类只用 ${spec.lists.join('、')}`)
    }
    for (const key of spec.lists) {
      const list = e[key]
      if (!Array.isArray(list) || !list.length) {
        problems.push(`${spec.kind}.${key}：至少要有 1 句`)
        continue
      }
      list.forEach((line, i) => {
        const where = `${spec.kind}.${key} 第 ${i + 1} 句`
        if (typeof line !== 'string' || !line.trim()) return problems.push(`${where}：不能是空的`)
        const marks: string[] = line.match(/\{[^}]*\}/g) ?? []
        const other = marks.filter((x) => x !== '{n}')
        if (other.length) problems.push(`${where}：只能用 {n} 这一个占位符，不能用 ${other.join('、')}`)
        if (spec.n && !marks.includes('{n}')) problems.push(`${where}：这一类每句都要有 {n}`)
        if (!spec.n && marks.includes('{n}')) problems.push(`${where}：这一类不能有 {n}`)
      })
    }
  }
  return problems
}

const TABLE = table as CommentaryTable

/** A kind's list, with {n} said as a number. */
function linesOf(kind: CommentaryKind, key: ListKey, n?: number): string[] {
  const list = TABLE.kinds.find((e) => e.kind === kind)?.[key] ?? []
  return n === undefined ? [...list] : list.map((l) => l.replaceAll('{n}', said(n)))
}

/** The ways of saying each kind; a kind with a goal and a save has both. `n` is a count or a rule's number. */
export const LINES = {
  decider: { goal: () => linesOf('decider', 'goal'), saved: () => linesOf('decider', 'saved') },
  draw: () => linesOf('draw', 'lines'),
  extra: () => linesOf('extra', 'lines'),
  notTwice: () => linesOf('notTwice', 'lines'),
  repeat: () => linesOf('repeat', 'lines'),
  bothMiddle: { goal: () => linesOf('bothMiddle', 'goal'), saved: () => linesOf('bothMiddle', 'saved') },
  middle: { goal: () => linesOf('middle', 'goal'), saved: () => linesOf('middle', 'saved') },
  wall: (n: number) => linesOf('wall', 'lines', n),
  bothSaved: () => linesOf('bothSaved', 'lines'),
  streak: (n: number) => linesOf('streak', 'lines', n),
  ruleFirst: { shot: (n: number) => linesOf('ruleFirst', 'shot', n), dive: (n: number) => linesOf('ruleFirst', 'dive', n) },
  sparring: () => linesOf('sparring', 'lines'),
}

const other = (s: AB): AB => (s === 'a' ? 'b' : 'a')
const ruleOf = (s: KickSource | null): number | null => (s && 'rule' in s ? s.rule : null)

/** The goals of each side after the kicks up to and with `i`. */
function score(kicks: readonly PenaltyKick[], i: number): Record<AB, number> {
  const goals = { a: 0, b: 0 }
  for (const k of kicks.slice(0, i + 1)) if (k.goal) goals[k.shooter]++
  return goals
}

/** How many of `shooter`'s kicks, back from and with `i`, went in (`goal` true) or were saved (false) in a row. */
function run(kicks: readonly PenaltyKick[], i: number, shooter: AB, goal: boolean): number {
  let n = 0
  for (let j = i; j >= 0; j--) {
    if (kicks[j].shooter !== shooter) continue
    if (kicks[j].goal !== goal) break
    n++
  }
  return n
}

interface Said {
  kind: CommentaryKind
  lines: string[]
}

/** Which kind kick `i` is, with its ways of saying it; null when none applies. */
function find(kicks: readonly PenaltyKick[], i: number, o: CommentaryOptions): Said | null {
  const k = kicks[i]
  if (!k) return null
  const keeper = other(k.shooter)
  const before = kicks.slice(0, i)

  // 1. The last kick (a match ends with a round, the fifth or later), and it settled the match: the other way, it would
  // be level.
  if (i === kicks.length - 1 && k.round >= REGULAR_ROUNDS && kicks[i - 1]?.round === k.round) {
    const g = score(kicks, i)
    const winner: AB | null = g.a === g.b ? null : g.a > g.b ? 'a' : 'b'
    if (winner && Math.abs(g.a - g.b) === 1 && (k.goal ? k.shooter === winner : keeper === winner))
      return { kind: 'decider', lines: k.goal ? LINES.decider.goal() : LINES.decider.saved() }
  }

  // 2. The last kick of a draw.
  if (o.draw && i === kicks.length - 1) return { kind: 'draw', lines: LINES.draw() }

  // 3. The first kick of the extra rounds.
  if (k.round === REGULAR_ROUNDS + 1 && before.every((x) => x.round <= REGULAR_ROUNDS)) return { kind: 'extra', lines: LINES.extra() }

  // 4. Saved on the side the shooter last scored on: the keeper was not caught out the same way twice.
  if (!k.goal) {
    const last = before.filter((x) => x.shooter === k.shooter && x.goal).at(-1)
    if (last && last.shot === k.dive) return { kind: 'notTwice', lines: LINES.notTwice() }
  }

  // 5. A rule used again: the shooter's for the shot, or the keeper's for the dive.
  const shotRule = ruleOf(k.shotBy)
  const diveRule = ruleOf(k.diveBy)
  const usedShot = shotRule !== null && before.some((x) => x.shooter === k.shooter && ruleOf(x.shotBy) === shotRule)
  const usedDive = diveRule !== null && before.some((x) => x.shooter === k.shooter && ruleOf(x.diveBy) === diveRule)
  if (usedShot || usedDive) return { kind: 'repeat', lines: LINES.repeat() }

  // 6. Both down the middle: in or saved by luck.
  if (k.shot === 'M' && k.dive === 'M') return { kind: 'bothMiddle', lines: k.goal ? LINES.bothMiddle.goal() : LINES.bothMiddle.saved() }

  // 7. Down the middle.
  if (k.shot === 'M') return { kind: 'middle', lines: k.goal ? LINES.middle.goal() : LINES.middle.saved() }

  if (!k.goal) {
    // 8. The keeper's saves in a row.
    const saves = run(kicks, i, k.shooter, false)
    if (saves >= 2) return { kind: 'wall', lines: LINES.wall(saves) }
    // 9. Both keepers, one after the other.
    const prev = kicks[i - 1]
    if (prev && prev.shooter === keeper && !prev.goal) return { kind: 'bothSaved', lines: LINES.bothSaved() }
  } else {
    // 10. The shooter's goals in a row.
    const goals = run(kicks, i, k.shooter, true)
    if (goals >= 3) return { kind: 'streak', lines: LINES.streak(goals) }
  }

  // 11. A rule at work for the first time (the ones used before were said in 5).
  if (shotRule !== null) return { kind: 'ruleFirst', lines: LINES.ruleFirst.shot(shotRule) }
  if (diveRule !== null) return { kind: 'ruleFirst', lines: LINES.ruleFirst.dive(diveRule) }

  // 12. The sparring partner, by its list.
  if (o.sparring?.[k.shooter] && k.shotBy && 'list' in k.shotBy) return { kind: 'sparring', lines: LINES.sparring() }

  return null
}

/** Which kind of line kick `i` gets; null for none. */
export function commentaryKind(kicks: readonly PenaltyKick[], i: number, o: CommentaryOptions = {}): CommentaryKind | null {
  return find(kicks, i, o)?.kind ?? null
}

/** The line of commentary for kick `i` of a match's `kicks`; null when there is none. The same each time. */
export function commentary(kicks: readonly PenaltyKick[], i: number, o: CommentaryOptions = {}): string | null {
  const s = find(kicks, i, o)
  if (!s) return null
  const pick = (((o.seed ?? 0) + i) % s.lines.length + s.lines.length) % s.lines.length
  return s.lines[pick]
}
