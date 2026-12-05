import type { PenaltyKick, PlaygroundMatch, PlaygroundPlayer, PlaygroundResults } from '../../../src/lib/playground/playground'

export const fish: PlaygroundPlayer = { sparring: false, anonymous: false, studentId: 12, displayName: '阿杰家的小鱼', division: 'junior', divisionName: '初中部', aiType: 'claude', avatar: { background: 'blue', border: null } }
export const bean: PlaygroundPlayer = { sparring: false, anonymous: false, studentId: 34, displayName: '莉莉家的豆豆', division: 'primary', divisionName: '小学部', aiType: null, avatar: null }
export const anon: PlaygroundPlayer = { sparring: false, anonymous: true, studentId: null, displayName: '匿名同学', division: null, divisionName: null, aiType: null, avatar: null }
export const sparring: PlaygroundPlayer = { sparring: true, anonymous: false, studentId: null, displayName: '陪练', division: null, divisionName: null, aiType: null, avatar: null }

/** Kicks for `rounds` rounds, A first in odd rounds; `goals(round, shooter)` says which went in. */
export function kicks(rounds: number, goals: (round: number, shooter: 'a' | 'b') => boolean): PenaltyKick[] {
  const out: PenaltyKick[] = []
  for (let r = 1; r <= rounds; r++) {
    for (const s of r % 2 ? (['a', 'b'] as const) : (['b', 'a'] as const)) {
      const goal = goals(r, s)
      out.push({ round: r, shooter: s, shot: 'L', dive: goal ? 'R' : 'L', goal, shotBy: { list: ((r - 1) % 5) + 1 }, diveBy: { list: ((r - 1) % 5) + 1 } })
    }
  }
  return out
}

const count = (ks: PenaltyKick[], s: 'a' | 'b') => ks.filter((k) => k.shooter === s && k.goal).length

/** A match won 3:2 by A in the five rounds. */
export const plain: PlaygroundMatch = (() => {
  const ks = kicks(5, (r, s) => (s === 'a' ? r <= 3 : r <= 2))
  return { id: 101, date: '2026-12-03', round: 1, a: fish, b: bean, goalsA: count(ks, 'a'), goalsB: count(ks, 'b'), winner: 'a', decidedBy: 'kicks', kicks: ks }
})()

/** Level after five, B wins in the second extra round (round 7). */
export const extra: PlaygroundMatch = (() => {
  const ks = kicks(7, (r, s) => (r <= 6 ? r % 2 === 1 : s === 'b'))
  return { id: 102, date: '2026-12-03', round: 1, a: anon, b: fish, goalsA: count(ks, 'a'), goalsB: count(ks, 'b'), winner: 'b', decidedBy: 'kicks', kicks: ks }
})()

/** Still level after the five extra rounds: a draw, 10:10. */
export const draw: PlaygroundMatch = (() => {
  const ks = kicks(10, () => true)
  return { id: 103, date: '2026-12-03', round: 2, a: bean, b: sparring, goalsA: 10, goalsB: 10, winner: null, decidedBy: 'draw', kicks: ks }
})()

export const day: PlaygroundResults = {
  date: '2026-12-03',
  standings: [
    { rank: 1, player: fish, played: 2, wins: 2, draws: 0, losses: 0, points: 6, goalsFor: 7, goalsAgainst: 4, goalDifference: 3 },
    { rank: 2, player: bean, played: 2, wins: 0, draws: 1, losses: 1, points: 1, goalsFor: 12, goalsAgainst: 13, goalDifference: -1 },
    { rank: 2, player: anon, played: 1, wins: 0, draws: 1, losses: 0, points: 1, goalsFor: 4, goalsAgainst: 5, goalDifference: -1 },
  ],
  matches: [plain, extra, draw],
}
