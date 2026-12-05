// A match as the steps of its replay (components/ui/Replay): the moment before the first kick, then each kick (who
// shot, where to, where the keeper dived, in or saved, the score after it, and a line of commentary when there is one:
// lib/playground/commentary.ts), then how it ended. Plain data, so it can be
// tested apart from the page; lib/playground/pitch.ts draws each step.
//
// Each step has its words twice: `label`, one plain sentence for screen readers, and `caption`, the same told in parts
// (a round, a side, a direction, in or saved) for the page to lay out for the eye (lib/playground/pitch.ts).
import type { ReplayStep } from '../ui/replay'
import { commentary } from './commentary'
import { studentNameParts } from '../ui/student-name'
import { endParts, endText, kickRoundName, playerName, playerText, REGULAR_ROUNDS, type AB, type PenaltyKick, type PlaygroundMatch, type Side, type WordPart } from './playground'

/** A part of a step's words: plain words, the round, a side's name, a direction, or in or saved. */
export type CaptionPart = WordPart | { round: number } | { side: Side } | { goal: boolean }

export interface ShootoutFrame extends ReplayStep {
  kind: 'start' | 'kick' | 'end'
  /** The round of penalties shown: the kick's, 1 before the first, the last one's at the end. */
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
  /** The step's words in parts, for the eye. */
  caption: CaptionPart[]
}

/** Where a shot or a dive went, as the shooter sees the goal. */
export const SIDE_WORDS: Record<Side, string> = { L: '左边', M: '中间', R: '右边' }

/** "第 3 轮罚球", or "第 6 轮罚球（加赛）". */
export const roundName = (round: number): string => kickRoundName(round)

const other = (s: AB): AB => (s === 'a' ? 'b' : 'a')

/** A step's parts as plain words: a side by its name and number. */
export function captionText(m: PlaygroundMatch, parts: readonly CaptionPart[]): string {
  return parts
    .map((p) => {
      if ('text' in p) return p.text
      if ('round' in p) return roundName(p.round)
      if ('who' in p) return playerText(m[p.who])
      if ('side' in p) return SIDE_WORDS[p.side]
      return p.goal ? '进了' : '扑出'
    })
    .join('')
}

/** The replay's steps of a match. */
export function shootoutFrames(m: PlaygroundMatch): ShootoutFrame[] {
  const name = (s: AB) => playerText(m[s])
  // The score by the names alone: a number beside it would read as part of it.
  const bare = (s: AB) => studentNameParts(playerName(m[s])).name
  const score = (a: number, b: number) => `比分 ${bare('a')} ${a}:${b} ${bare('b')}`
  const startParts: CaptionPart[] = [{ round: 1 }, { text: '由' }, { who: 'a' }, { text: '先罚' }]
  const frames: ShootoutFrame[] = [
    {
      kind: 'start',
      round: 1,
      extra: false,
      kick: null,
      goalsA: 0,
      goalsB: 0,
      commentary: null,
      caption: startParts,
      label: `${name('a')}对${name('b')}，开始前 0:0。${captionText(m, startParts)}。`,
    },
  ]
  let a = 0
  let b = 0
  const talk = { seed: m.id, sparring: { a: m.a.sparring, b: m.b.sparring }, draw: m.winner === null }
  m.kicks.forEach((k, i) => {
    if (k.goal) {
      if (k.shooter === 'a') a++
      else b++
    }
    const parts: CaptionPart[] = [
      { round: k.round },
      { text: '：' },
      { who: k.shooter },
      { text: '罚球，射向' },
      { side: k.shot },
      { text: '；' },
      { who: other(k.shooter) },
      { text: '扑向' },
      { side: k.dive },
      { text: '，' },
      { goal: k.goal },
    ]
    const line = commentary(m.kicks, i, talk)
    // The line after the sentence, for screen readers too (the strip that shows it is hidden from them).
    const said = line ? (/[！？]$/.test(line) ? line : `${line}。`) : ''
    frames.push({
      kind: 'kick',
      round: k.round,
      extra: k.round > REGULAR_ROUNDS,
      kick: k,
      goalsA: a,
      goalsB: b,
      commentary: line,
      caption: parts,
      label: `${captionText(m, parts)}。${score(a, b)}。${said}`,
    })
  })
  const lastRound = m.kicks.at(-1)?.round ?? 1
  frames.push({
    kind: 'end',
    round: lastRound,
    extra: lastRound > REGULAR_ROUNDS,
    kick: null,
    goalsA: m.goalsA,
    goalsB: m.goalsB,
    commentary: null,
    caption: [{ text: '比赛结束：' }, ...endParts(m)],
    label: `比赛结束：${endText(m)}。`,
  })
  return frames
}

export { endText }
