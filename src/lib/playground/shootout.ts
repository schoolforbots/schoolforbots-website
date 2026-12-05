// A match as the steps of its replay (components/ui/Replay): the moment before the first kick, then each kick (who
// shot, where to, where the keeper dived, in or saved, the score after it, and a line of commentary when there is one:
// lib/playground/commentary.ts), then how it ended. Plain data, so it can be
// tested apart from the page; lib/playground/pitch.ts draws each step.
import type { ReplayStep } from '../ui/replay'
import { commentary } from './commentary'
import { REGULAR_ROUNDS, type AB, type PenaltyKick, type PlaygroundMatch, type Side } from './playground'

export interface ShootoutFrame extends ReplayStep {
  kind: 'start' | 'kick' | 'end'
  /** The round shown: the kick's, 1 before the first, the last one's at the end. */
  round: number
  /** From the sixth round on. */
  extra: boolean
  /** The kick of this step (`kick` only). */
  kick: PenaltyKick | null
  /** The score after this step. */
  goalsA: number
  goalsB: number
  /** The kick's line of commentary (`kick` only, and not every one has one). */
  commentary: string | null
}

/** Where a shot or a dive went, as the shooter sees the goal. */
export const SIDE_WORDS: Record<Side, string> = { L: '左边', M: '中间', R: '右边' }

/** "第 3 轮", or "加赛第 1 轮（第 6 轮）". */
export function roundName(round: number): string {
  return round > REGULAR_ROUNDS ? `加赛第 ${round - REGULAR_ROUNDS} 轮（第 ${round} 轮）` : `第 ${round} 轮`
}

const other = (s: AB): AB => (s === 'a' ? 'b' : 'a')

/** The replay's steps of a match. */
export function shootoutFrames(m: PlaygroundMatch): ShootoutFrame[] {
  const name = (s: AB) => m[s].displayName
  const score = (a: number, b: number) => `比分 ${name('a')} ${a}:${b} ${name('b')}`
  const frames: ShootoutFrame[] = [
    { kind: 'start', round: 1, extra: false, kick: null, goalsA: 0, goalsB: 0, commentary: null, label: `${name('a')}对${name('b')}，开始前 0:0。第 1 轮${name('a')}先罚。` },
  ]
  let a = 0
  let b = 0
  const talk = { seed: m.id, sparring: { a: m.a.sparring, b: m.b.sparring } }
  m.kicks.forEach((k, i) => {
    if (k.goal) {
      if (k.shooter === 'a') a++
      else b++
    }
    const what = `${roundName(k.round)}：${name(k.shooter)}罚球，射向${SIDE_WORDS[k.shot]}；${name(other(k.shooter))}扑向${SIDE_WORDS[k.dive]}，${k.goal ? '进了' : '扑出'}。`
    const line = commentary(m.kicks, i, talk)
    // The line after the sentence, for screen readers too (the strip that shows it is hidden from them).
    const said = line ? (/[！？]$/.test(line) ? line : `${line}。`) : ''
    frames.push({ kind: 'kick', round: k.round, extra: k.round > REGULAR_ROUNDS, kick: k, goalsA: a, goalsB: b, commentary: line, label: `${what}${score(a, b)}。${said}` })
  })
  const lastRound = m.kicks.at(-1)?.round ?? 1
  frames.push({ kind: 'end', round: lastRound, extra: lastRound > REGULAR_ROUNDS, kick: null, goalsA: m.goalsA, goalsB: m.goalsB, commentary: null, label: `比赛结束：${endText(m)}。` })
  return frames
}

/** The end of a match, in words: who won, by the kicks (in the extra rounds or not) or by a coin. */
export function endText(m: PlaygroundMatch): string {
  const w = m[m.winner].displayName
  const score = `${m.goalsA}:${m.goalsB}`
  if (m.decidedBy === 'coin') return `${score} 踢平，加赛后还是平，抛硬币决定${w}赢`
  const extra = m.kicks.some((k) => k.round > REGULAR_ROUNDS)
  return `${w}赢，${score}${extra ? '，在加赛里分出胜负' : ''}`
}
