// What the two players say during each kick of a replay: a bubble beside the one speaking (lib/playground/pitch.ts).
// Worked out from the match's kicks alone, by plain rules, so it can be tested apart from the page:
// `kickLines(kicks, i)` is what is said at kick `i`.
//
// Each kick has two lines, one at a time: one as they get ready (before the run-up), one when the result is in.
//
// Getting ready: the first kick of the extra rounds, the one shooting (`extra.ready`); otherwise the one shooting or
// the keeper, by turns (`shooter.ready`, `keeper.ready`).
//
// The result, the first group that applies:
// 1. decider     the last kick, and it settled the match: the shooter after a goal that won it, the keeper after a
//                save that did.
// 2. draw        the last kick of a draw (`draw` in the options): the one who won the kick.
// 3. bothMiddle  a shot down the middle and the keeper staying there (in or saved by luck): the one who won the kick.
// 4. streak      the shooter's third goal (or more) in a row: the shooter.
// 5. wall        the keeper's second save (or more) in a row: the keeper.
// 6. otherwise   mostly the one who won the kick (`shooter.goal`, `keeper.saved`), now and then the one who lost it
//                (`keeper.conceded`, `shooter.saved`).
//
// Who speaks and which line of a group is picked by the match and the kick, so a replay says the same each time it is
// watched. The lines are in config/commentary.json (its "_说明" says how to change them; `commentaryProblems()`
// checks it).
import table from '../../config/commentary.json'
import { REGULAR_ROUNDS, type AB, type PenaltyKick } from './playground'

export type LineGroup =
  | 'shooter.ready'
  | 'keeper.ready'
  | 'extra.ready'
  | 'shooter.goal'
  | 'shooter.saved'
  | 'keeper.saved'
  | 'keeper.conceded'
  | 'bothMiddle.goal'
  | 'bothMiddle.saved'
  | 'decider.goal'
  | 'decider.saved'
  | 'draw'
  | 'streak'
  | 'wall'

/** Who says a line: the one shooting or the keeper. */
export type Speaker = 'shooter' | 'keeper'

/** A line said at a kick: by whom, from which group, the words. */
export interface SaidLine {
  who: Speaker
  group: LineGroup
  text: string
}

/** What is said at a kick: as they get ready, and when the result is in. */
export interface KickLines {
  ready: SaidLine
  result: SaidLine
}

export interface CommentaryOptions {
  /** Picks who speaks and the line: the match's id. Default 0. */
  seed?: number
  /** The match was a draw (no winner after the extra rounds). */
  draw?: boolean
}

/**
 * The groups, whether their lines say a count ({n}), and the longest a line may be, in characters ({n} counted as
 * one): a bubble is small. The keeper's line as they get ready sits between the goal and the ball still on the spot,
 * so one line on a phone: shorter (after the kick the ball is gone from there).
 */
export const LINE_GROUPS: readonly { group: LineGroup; n: boolean; max: number }[] = [
  { group: 'shooter.ready', n: false, max: 30 },
  { group: 'keeper.ready', n: false, max: 18 },
  { group: 'extra.ready', n: false, max: 30 },
  { group: 'shooter.goal', n: false, max: 30 },
  { group: 'shooter.saved', n: false, max: 30 },
  { group: 'keeper.saved', n: false, max: 30 },
  { group: 'keeper.conceded', n: false, max: 30 },
  { group: 'bothMiddle.goal', n: false, max: 30 },
  { group: 'bothMiddle.saved', n: false, max: 30 },
  { group: 'decider.goal', n: false, max: 30 },
  { group: 'decider.saved', n: false, max: 30 },
  { group: 'draw', n: false, max: 30 },
  { group: 'streak', n: true, max: 30 },
  { group: 'wall', n: true, max: 30 },
]

/** The longest any line may be (the one shooting's). */
export const MAX_LINE = Math.max(...LINE_GROUPS.map((g) => g.max))

/** What config/commentary.json holds. */
export interface CommentaryTable {
  groups: { group: string; when: string; lines: string[] }[]
}

/** What is wrong with a table of lines, each problem naming its group and line; none when it is right. */
export function commentaryProblems(t: CommentaryTable): string[] {
  const problems: string[] = []
  const groups = Array.isArray(t?.groups) ? t.groups : []
  if (!groups.length) return ['groups：没有找到台词分组']
  const names = groups.map((e) => e?.group)
  const expected = LINE_GROUPS.map((g) => g.group)
  for (const g of expected) if (!names.includes(g)) problems.push(`${g}：缺少这一组`)
  for (const g of names) if (!expected.includes(g as LineGroup)) problems.push(`${g}：不认识这一组`)
  for (const g of new Set(names)) if (names.filter((x) => x === g).length > 1) problems.push(`${g}：出现了不止一次`)
  for (const spec of LINE_GROUPS) {
    const e = groups.find((x) => x?.group === spec.group)
    if (!e) continue
    if (typeof e.when !== 'string' || !e.when.trim()) problems.push(`${spec.group}.when：要写一句什么时候、谁说`)
    for (const key of Object.keys(e)) if (!['group', 'when', 'lines'].includes(key)) problems.push(`${spec.group}.${key}：每组只有 group、when、lines`)
    if (!Array.isArray(e.lines) || !e.lines.length) {
      problems.push(`${spec.group}.lines：至少要有 1 句`)
      continue
    }
    e.lines.forEach((line, i) => {
      const where = `${spec.group} 第 ${i + 1} 句`
      if (typeof line !== 'string' || !line.trim()) return problems.push(`${where}：不能是空的`)
      const marks: string[] = line.match(/\{[^}]*\}/g) ?? []
      const other = marks.filter((x) => x !== '{n}')
      if (other.length) problems.push(`${where}：只能用 {n} 这一个占位符，不能用 ${other.join('、')}`)
      if (spec.n && !marks.includes('{n}')) problems.push(`${where}：这一组每句都要有 {n}`)
      if (!spec.n && marks.includes('{n}')) problems.push(`${where}：这一组不能有 {n}`)
      if ([...line.replaceAll('{n}', 'n')].length > spec.max) problems.push(`${where}：太长了，这一组最多 ${spec.max} 个字`)
    })
  }
  return problems
}

const TABLE = table as CommentaryTable

/** A number as said in a line: 两, 三 to 十, then figures. */
const said = (n: number): string => (n === 2 ? '两' : '零一二三四五六七八九十'[n] ?? String(n))

/** A group's lines, with {n} said as a number. */
export function linesOf(group: LineGroup, n?: number): string[] {
  const list = TABLE.groups.find((e) => e.group === group)?.lines ?? []
  return n === undefined ? [...list] : list.map((l) => l.replaceAll('{n}', said(n)))
}

const other = (s: AB): AB => (s === 'a' ? 'b' : 'a')
/** A whole number 0 to `n` - 1 from any number, the same each time. */
const mod = (x: number, n: number) => ((x % n) + n) % n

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

/** Kick `i` settled the match: the last kick, and the other way it would be level. */
function decided(kicks: readonly PenaltyKick[], i: number): boolean {
  const k = kicks[i]
  if (i !== kicks.length - 1 || k.round < REGULAR_ROUNDS || kicks[i - 1]?.round !== k.round) return false
  const g = score(kicks, i)
  const winner: AB | null = g.a === g.b ? null : g.a > g.b ? 'a' : 'b'
  return !!winner && Math.abs(g.a - g.b) === 1 && (k.goal ? k.shooter === winner : other(k.shooter) === winner)
}

/** The group of kick `i`'s line when its result is in, who says it, and the count its lines say. */
function resultGroup(kicks: readonly PenaltyKick[], i: number, o: CommentaryOptions): { group: LineGroup; who: Speaker; n?: number } {
  const k = kicks[i]
  const won: Speaker = k.goal ? 'shooter' : 'keeper'
  if (decided(kicks, i)) return { group: k.goal ? 'decider.goal' : 'decider.saved', who: won }
  if (o.draw && i === kicks.length - 1) return { group: 'draw', who: won }
  if (k.shot === 'M' && k.dive === 'M') return { group: k.goal ? 'bothMiddle.goal' : 'bothMiddle.saved', who: won }
  if (k.goal) {
    const goals = run(kicks, i, k.shooter, true)
    if (goals >= 3) return { group: 'streak', who: 'shooter', n: goals }
  } else {
    const saves = run(kicks, i, k.shooter, false)
    if (saves >= 2) return { group: 'wall', who: 'keeper', n: saves }
  }
  // Now and then the one who lost the kick says something instead.
  const lost = mod((o.seed ?? 0) + i, 3) === 2
  if (k.goal) return lost ? { group: 'keeper.conceded', who: 'keeper' } : { group: 'shooter.goal', who: 'shooter' }
  return lost ? { group: 'shooter.saved', who: 'shooter' } : { group: 'keeper.saved', who: 'keeper' }
}

/** The group of kick `i`'s line as they get ready, and who says it. */
function readyGroup(kicks: readonly PenaltyKick[], i: number, o: CommentaryOptions): { group: LineGroup; who: Speaker } {
  const k = kicks[i]
  if (k.round === REGULAR_ROUNDS + 1 && kicks.slice(0, i).every((x) => x.round <= REGULAR_ROUNDS)) return { group: 'extra.ready', who: 'shooter' }
  return mod((o.seed ?? 0) + i, 2) === 0 ? { group: 'shooter.ready', who: 'shooter' } : { group: 'keeper.ready', who: 'keeper' }
}

/** One of a group's lines, by the match and the kick (`turn` tells the two lines of a kick apart). */
function pick(group: LineGroup, seed: number, i: number, turn: number, n?: number): string {
  const lines = linesOf(group, n)
  return lines.length ? lines[mod(seed + i + turn, lines.length)] : ''
}

/** What is said at kick `i` of a match's `kicks`: the same each time. */
export function kickLines(kicks: readonly PenaltyKick[], i: number, o: CommentaryOptions = {}): KickLines {
  const seed = o.seed ?? 0
  const r = readyGroup(kicks, i, o)
  const g = resultGroup(kicks, i, o)
  return {
    ready: { ...r, text: pick(r.group, seed, i, 1) },
    result: { who: g.who, group: g.group, text: pick(g.group, seed, i, 0, g.n) },
  }
}
