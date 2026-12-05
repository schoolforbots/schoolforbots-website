// A match as the steps of its replay (components/ui/Replay): the moment before the first kick, then each kick (who
// shot, where to, where the keeper dived, in or saved, the score after it, and a line of commentary when there is one:
// lib/playground/commentary.ts), then how it ended. Plain data, so it can be
// tested apart from the page; lib/playground/pitch.ts draws each step.
//
// A kick is one step, played in phases (`KickPhase`, `phases`): the players walk to their places (changing sides
// when the other one shoots now), a moment to get ready, the run-up and the shot, the dive half a beat later, then the
// result with its line of commentary. Each step's `at` is when it starts, so the replay waits as long as its phases
// take; a jump or a step back shows the end of the kick at once.
//
// Each step has its words twice: `label`, one plain sentence for screen readers, and `caption`, the same told in parts
// (a round, a side, a direction, in or saved) for the page to lay out for the eye (lib/playground/pitch.ts).
import type { ReplayStep, ReplayTiming } from '../ui/replay'
import { commentary } from './commentary'
import { studentNameParts } from '../ui/student-name'
import { endParts, endText, kickRoundName, playerName, playerText, REGULAR_ROUNDS, type AB, type PenaltyKick, type PlaygroundMatch, type Side, type WordPart } from './playground'

/**
 * The phases of a step, in order: `extra` the card before the first kick of the extra rounds, `walk` the players to
 * their places (both coming on before the first kick), `ready` a moment to get ready (the ball on the spot, the keeper
 * on his line), `runup` the run-up, `shot` the ball flying, `dive` the keeper diving, `result` 进了 or 扑出 and the
 * line of commentary. `done` is a step shown at once.
 */
export type KickPhase = 'extra' | 'walk' | 'ready' | 'runup' | 'shot' | 'dive' | 'result'

/** How long each phase lasts at 1×, in ms. */
export const PHASE_MS: Record<KickPhase, number> = { extra: 1200, walk: 600, ready: 900, runup: 350, shot: 200, dive: 350, result: 1400 }

/** The players coming on before the first kick: a longer walk, then a moment. */
export const START_MS = { walk: 900, ready: 1300 }

/** A phase of a step and when it starts, in ms at 1× from the step's start. */
export interface PhaseAt {
  phase: KickPhase
  at: number
}

/**
 * A part of a step's words: plain words, the round, a side's name, a direction, or in or saved; `after` the phase of
 * the kick it tells (the page shows it from then on).
 */
export type CaptionPart = (WordPart | { round: number } | { side: Side } | { goal: boolean }) & { after?: 'shot' | 'dive' | 'result' }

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
  /** The score before this step's kick (the same as after it but for a kick). */
  before: Record<AB, number>
  /** The one shooting changed from the step before: the players change places as the step starts. */
  swap: boolean
  /** The first kick of the extra rounds: a 加赛 card before it. */
  firstExtra: boolean
  /** The step's phases, in order (none for the end). */
  phases: PhaseAt[]
  /** The step's words in parts, for the eye. */
  caption: CaptionPart[]
}

/** The phases of a kick (`firstExtra`: after a 加赛 card), or of the players coming on (`start`). */
export function kickPhases(kind: ShootoutFrame['kind'], firstExtra = false): PhaseAt[] {
  if (kind === 'end') return []
  if (kind === 'start') return [
    { phase: 'walk', at: 0 },
    { phase: 'ready', at: START_MS.walk },
  ]
  const order: KickPhase[] = firstExtra ? ['extra', 'walk', 'ready', 'runup', 'shot', 'dive', 'result'] : ['walk', 'ready', 'runup', 'shot', 'dive', 'result']
  let at = 0
  return order.map((phase) => {
    const p = { phase, at }
    at += PHASE_MS[phase]
    return p
  })
}

/** How long a step lasts at 1×, in ms: its phases, one after another. */
export function stepMs(kind: ShootoutFrame['kind'], firstExtra = false): number {
  if (kind === 'end') return 0
  if (kind === 'start') return START_MS.walk + START_MS.ready
  const last = kickPhases(kind, firstExtra).at(-1)!
  return last.at + PHASE_MS[last.phase]
}

/** Where a shot or a dive went, as the shooter sees the goal. */
export const SIDE_WORDS: Record<Side, string> = { L: '左边', M: '中间', R: '右边' }

/** Said after a kick where the shot and the dive both went down the middle. */
export const BOTH_MIDDLE_NOTE = '（两边都选了中路，进不进看运气）'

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

/** The replay's timing: each step as long as its phases (`at`), the longest kick (after the 加赛 card) kept whole. */
export const SHOOTOUT_TIMING: Required<ReplayTiming> = { fixedMs: 1800, minMs: 400, maxMs: stepMs('kick', true) }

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
      before: { a: 0, b: 0 },
      swap: false,
      firstExtra: false,
      phases: kickPhases('start'),
      at: 0,
      caption: startParts,
      label: `${name('a')}对${name('b')}，开始前 0:0。${captionText(m, startParts)}。`,
    },
  ]
  let a = 0
  let b = 0
  const talk = { seed: m.id, sparring: { a: m.a.sparring, b: m.b.sparring }, draw: m.winner === null }
  let at = stepMs('start')
  let shooting: AB = 'a'
  m.kicks.forEach((k, i) => {
    const before = { a, b }
    if (k.goal) {
      if (k.shooter === 'a') a++
      else b++
    }
    const parts: CaptionPart[] = [
      { round: k.round },
      { text: '：' },
      { who: k.shooter },
      { text: '罚球，' },
      { text: '射向', after: 'shot' },
      { side: k.shot, after: 'shot' },
      { text: '；', after: 'dive' },
      { who: other(k.shooter), after: 'dive' },
      { text: '扑向', after: 'dive' },
      { side: k.dive, after: 'dive' },
      { text: '，', after: 'result' },
      { goal: k.goal, after: 'result' },
      // Both down the middle: the school leaves it to luck, half and half.
      ...(k.shot === 'M' && k.dive === 'M' ? [{ text: BOTH_MIDDLE_NOTE, after: 'result' as const }] : []),
    ]
    const line = commentary(m.kicks, i, talk)
    // The line after the sentence, for screen readers too (the strip that shows it is hidden from them).
    const said = line ? (/[！？]$/.test(line) ? line : `${line}。`) : ''
    const firstExtra = k.round === REGULAR_ROUNDS + 1 && (i === 0 || m.kicks[i - 1].round <= REGULAR_ROUNDS)
    frames.push({
      kind: 'kick',
      round: k.round,
      extra: k.round > REGULAR_ROUNDS,
      kick: k,
      goalsA: a,
      goalsB: b,
      commentary: line,
      before,
      swap: k.shooter !== shooting,
      firstExtra,
      phases: kickPhases('kick', firstExtra),
      at,
      caption: parts,
      label: `${captionText(m, parts)}。${score(a, b)}。${said}`,
    })
    at += stepMs('kick', firstExtra)
    shooting = k.shooter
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
    before: { a: m.goalsA, b: m.goalsB },
    swap: false,
    firstExtra: false,
    phases: [],
    at,
    caption: [{ text: '比赛结束：' }, ...endParts(m)],
    label: `比赛结束：${endText(m)}。`,
  })
  return frames
}

export { endText }
