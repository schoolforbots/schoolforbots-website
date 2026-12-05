// A match as the steps of its replay (components/ui/Replay): the moment before the first kick (who plays whom, 0:0),
// then each kick (who shot, where to, where the keeper dived, in or saved, the score after it, and what the two say:
// lib/playground/commentary.ts), then how it ended. Plain data, so it can be tested apart from the page;
// lib/playground/pitch.ts draws each step.
//
// A kick is one step, played in phases (`KickPhase`, `phases`): the players walk to their places from where the kick
// before left them (changing sides when the other one shoots now; the first kick has no walk, the players are there
// already), a moment to get ready (a line from one of them), the run-up and the shot, the dive half a beat later, then
// the result (and a line). Each step's `at` is when it starts, so the replay waits as long as its phases take; a jump
// or a step back shows the end of the kick at once.
//
// Each step has its words twice: `label`, one plain sentence for screen readers, and `caption`, the same told in parts
// (a round, a side, a direction, in or saved) for the page to lay out for the eye (lib/playground/pitch.ts). Both
// keep to what happened; what the players say is only in the picture's bubbles, not read out, so each kick's sentence
// stays short as it is read while the replay plays.
import type { ReplayStep, ReplayTiming } from '../ui/replay'
import { kickLines, type KickLines } from './commentary'
import { studentNameParts } from '../ui/student-name'
import { endParts, endText, kickRoundName, playerName, playerText, REGULAR_ROUNDS, type AB, type PenaltyKick, type PlaygroundMatch, type Side, type WordPart } from './playground'

/**
 * The phases of a step, in order: `extra` the card before the first kick of the extra rounds, `walk` the players to
 * their places (both coming on before the first kick), `ready` a moment to get ready (the ball on the spot, the keeper
 * on his line, a line from one of them), `runup` the run-up, `shot` the ball flying, `dive` the keeper diving, `result`
 * 进了 or 扑出 and a line. `done` is a step shown at once.
 */
export type KickPhase = 'extra' | 'walk' | 'ready' | 'runup' | 'shot' | 'dive' | 'result'

/** How long each phase lasts at 1×, in ms (getting ready and the result long enough to read a line). */
export const PHASE_MS: Record<KickPhase, number> = { extra: 1200, walk: 600, ready: 1800, runup: 350, shot: 200, dive: 350, result: 2000 }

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
  /** What the two say at the kick (`kick` only). */
  said: KickLines | null
  /** The kick of the step before (a kick, or the end), where the players start from; null before the first kick. */
  lastKick: PenaltyKick | null
  /** The score before this step's kick (the same as after it but for a kick). */
  before: Record<AB, number>
  /** The one shooting changed from the step before: the players change places as the step starts. */
  swap: boolean
  /** The side behind the ball in this step: the kick's; the first kick's before it, the last one's at the end. */
  shooter: AB
  /** The first kick of the extra rounds: a 加赛 card before it. */
  firstExtra: boolean
  /** The step's phases, in order (none for the end). */
  phases: PhaseAt[]
  /** The step's words in parts, for the eye. */
  caption: CaptionPart[]
}

/**
 * The phases of a kick (`firstExtra`: after a 加赛 card; `first`: the first kick, no walk, the players already at
 * their places), or of the players coming on (`start`).
 */
export function kickPhases(kind: ShootoutFrame['kind'], firstExtra = false, first = false): PhaseAt[] {
  if (kind === 'end') return []
  if (kind === 'start') return [
    { phase: 'walk', at: 0 },
    { phase: 'ready', at: START_MS.walk },
  ]
  const order: KickPhase[] = [...(firstExtra ? (['extra'] as const) : []), ...(first ? [] : (['walk'] as const)), 'ready', 'runup', 'shot', 'dive', 'result']
  let at = 0
  return order.map((phase) => {
    const p = { phase, at }
    at += PHASE_MS[phase]
    return p
  })
}

/** How long a step lasts at 1×, in ms: its phases, one after another. */
export function stepMs(kind: ShootoutFrame['kind'], firstExtra = false, first = false): number {
  if (kind === 'end') return 0
  if (kind === 'start') return START_MS.walk + START_MS.ready
  const last = kickPhases(kind, firstExtra, first).at(-1)!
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
  // The score by the names alone: a number beside it would read as part of it.
  const bare = (s: AB) => studentNameParts(playerName(m[s])).name
  const score = (a: number, b: number) => `比分 ${bare('a')} ${a}:${b} ${bare('b')}`
  // Before the first kick, who plays whom and the score; the round and who shoots are the first kick's to say.
  const startParts: CaptionPart[] = [{ who: 'a' }, { text: '对' }, { who: 'b' }, { text: '，比分 0:0' }]
  // The side behind the ball: the first kick's before it.
  let shooting: AB = m.kicks[0]?.shooter ?? 'a'
  const frames: ShootoutFrame[] = [
    {
      kind: 'start',
      round: 1,
      extra: false,
      kick: null,
      goalsA: 0,
      goalsB: 0,
      said: null,
      lastKick: null,
      before: { a: 0, b: 0 },
      swap: false,
      shooter: shooting,
      firstExtra: false,
      phases: kickPhases('start'),
      at: 0,
      caption: startParts,
      label: `${captionText(m, startParts)}。`,
    },
  ]
  let a = 0
  let b = 0
  const talk = { seed: m.id, draw: m.winner === null }
  let at = stepMs('start')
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
    const firstExtra = k.round === REGULAR_ROUNDS + 1 && (i === 0 || m.kicks[i - 1].round <= REGULAR_ROUNDS)
    frames.push({
      kind: 'kick',
      round: k.round,
      extra: k.round > REGULAR_ROUNDS,
      kick: k,
      goalsA: a,
      goalsB: b,
      said: kickLines(m.kicks, i, talk),
      lastKick: i > 0 ? m.kicks[i - 1] : null,
      before,
      swap: k.shooter !== shooting,
      shooter: k.shooter,
      firstExtra,
      phases: kickPhases('kick', firstExtra, i === 0),
      at,
      caption: parts,
      label: `${captionText(m, parts)}。${score(a, b)}。`,
    })
    at += stepMs('kick', firstExtra, i === 0)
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
    said: null,
    lastKick: m.kicks.at(-1) ?? null,
    before: { a: m.goalsA, b: m.goalsB },
    swap: false,
    shooter: shooting,
    firstExtra: false,
    phases: [],
    at,
    caption: [{ text: '比赛结束：' }, ...endParts(m)],
    label: `比赛结束：${endText(m)}。`,
  })
  return frames
}

export { endText }
