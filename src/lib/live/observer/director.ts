import { STALE_MS, type Facts } from '../facts'
import { hashOf, type View } from '../view'
import { advance, CHANGE_MS, type History } from './changes'
import { farewell, lineFor } from './copy'
import { candidates, choose, type Reason, type Target, type Visit } from './select'

const DWELL = 15_000
const LINE_MS = 5_000
export const LIMIT = 60_000

interface Intent {
  sequence: number
  view: View
  location: string
  session?: number
  reason: Reason
  source: 'class' | 'club' | 'club.square'
}

export interface Stage {
  sequence: number
  frame: number
  view: View
  visibility: 'clear' | 'limited' | 'not-ready'
  // Only count student roles that are actually visible after cropping and overlays.
  visibleSeats?: number
  visibleSpectators?: number
}

export interface Input {
  now: number // wall clock, for freshness
  monotonic: number // elapsed clock, for the tour
  facts?: Facts // omit on a timer wake or a stage callback
  action?: 'pause' | 'hide' | 'resume' | 'next' | 'end'
  stage?: Stage
  displayed?: number // caption token acknowledged after paint
}

interface Speech {
  token: number
  text: string
  shownAt?: number
  followUp?: string
  second?: boolean
  changeAt?: number
}

export interface Tour {
  mode: 'following' | 'manual' | 'ended'
  elapsed: number
  monotonic: number
  history?: History
  visits: Visit[]
  sequence: number
  token: number
  intent?: Intent
  request?: Intent // issued once per move, never on routine updates
  visibility?: 'clear' | 'limited'
  speech?: Speech
  caption?: { token: number; text: string }
  entered?: number
  nextChoice?: number
  nextIn?: number
  offerStay?: boolean
  unavailable?: boolean
  closing?: string
}

function end(tour: Tour): Tour {
  return { mode: 'ended', elapsed: tour.elapsed, monotonic: tour.monotonic, visits: [],
    sequence: tour.sequence, token: tour.token, closing: farewell }
}

function move(tour: Tour, target: Target, reason: Reason) {
  const { view, location, session } = target
  tour.offerStay = false
  const source = view.kind === 'building' ? 'class' : view.kind === 'plaza' ? 'club.square' : 'club'
  tour.intent = tour.request = { view, location, session, sequence: ++tour.sequence, reason, source }
  tour.entered = tour.nextChoice = undefined
  tour.visibility = tour.speech = undefined
}

function present(tour: Tour, target: Target, input: Input, last?: Tour) {
  const history = tour.history!
  const { stage } = input
  const frame = history.facts.generatedAt
  const source = target.view.kind === 'building' ? 'class' : 'club'
  if (frame !== last?.history?.facts.generatedAt) {
    tour.visibility = undefined
    // An intervening frame can invalidate a question before its own paint ever completes.
    if (!history.continuous[source] || tour.speech?.shownAt === undefined ||
        (tour.speech.followUp && lineFor(target, history.facts, true)?.followUp !== tour.speech.followUp)) {
      tour.speech = undefined
    }
  }
  if (stage && stage.sequence === tour.sequence && stage.frame === frame) {
    if (hashOf(stage.view) !== target.location || stage.visibility === 'not-ready') {
      tour.visibility = tour.speech = undefined
      return
    }
    const missingRoles = target.view.kind === 'table' &&
      (stage.visibleSeats !== 3 || stage.visibleSpectators !== 2)
    tour.visibility = missingRoles ? 'limited' : stage.visibility
  }
  if (!tour.visibility) return
  const played = target.change && tour.visits.some(v =>
    v.location === target.location && v.changeAt === target.change?.at)
  const skip = played && tour.speech?.changeAt !== target.change?.at
  const cue = lineFor(skip ? { ...target, change: undefined } : target, history.facts, tour.visibility === 'clear')
  if (!cue) {
    tour.speech = undefined
    return
  }
  let speech = tour.speech
  if (!speech || speech.text !== cue.text || speech.changeAt !== cue.changeAt) {
    speech = { ...cue, token: ++tour.token }
  } else {
    speech = { ...speech, followUp: cue.followUp }
  }
  // Start the clock only after this exact caption was shown on the intended frame.
  if (speech.shownAt === undefined && input.displayed === speech.token && last?.caption?.token === speech.token &&
      last.history?.facts.generatedAt === frame) {
    speech.shownAt = tour.elapsed
    if (tour.entered === undefined) {
      tour.entered = tour.elapsed
      tour.nextChoice = tour.elapsed + DWELL
      if (tour.visits.at(-1)?.location !== target.location) {
        tour.visits.push({ location: target.location, entered: tour.elapsed })
      }
    }
    if (speech.changeAt !== undefined) tour.visits.at(-1)!.changeAt = speech.changeAt
  }
  if (speech.shownAt !== undefined && tour.elapsed >= speech.shownAt + LINE_MS && !speech.second && speech.followUp) {
    speech = { ...speech, token: ++tour.token, second: true, shownAt: undefined }
  }
  tour.speech = speech
  const text = speech.second ? speech.followUp : speech.text
  if (text && (speech.shownAt === undefined || tour.elapsed < speech.shownAt + LINE_MS)) {
    tour.caption = { token: speech.token, text }
  }
}

// One cancellable wake for all deadlines. A wake never requests a snapshot.
function schedule(tour: Tour, now: number) {
  const { history, speech } = tour
  const delays: number[] = []
  if (tour.mode === 'following') {
    delays.push(LIMIT - tour.elapsed)
    if (tour.nextChoice !== undefined) delays.push(tour.nextChoice - tour.elapsed)
  }
  if (history) {
    for (const at of [history.facts.classAt, history.facts.clubAt]) {
      if (at !== null) delays.push(at + STALE_MS + 1 - now)
    }
    for (const change of history.changes) delays.push(change.at + CHANGE_MS - now)
  }
  if (speech?.shownAt !== undefined) delays.push(speech.shownAt + LINE_MS - tour.elapsed)
  const future = delays.filter(delay => delay > 0)
  tour.nextIn = future.length ? Math.min(...future) : undefined
  return tour
}

/** Call once per action/frame, giving a user action precedence over a simultaneous deadline. */
export function step(last: Tour | undefined, input: Input): Tour {
  if (last?.mode === 'ended') return last
  const { now, monotonic, action } = input
  const elapsed = Math.min(LIMIT, (last?.elapsed ?? 0) +
    (last?.mode === 'following' ? Math.max(0, monotonic - last.monotonic) : 0))
  const tour: Tour = {
    ...last, elapsed, monotonic, mode: last?.mode ?? 'following', sequence: last?.sequence ?? 0,
    token: last?.token ?? 0, visits: last?.visits.map(v => ({ ...v })) ?? [],
    request: undefined, caption: undefined, unavailable: false,
  }
  if (action === 'end' || elapsed >= LIMIT) return end(tour)
  const resume = tour.mode === 'manual'
  const manual = action === 'pause' || action === 'hide' || (resume && action !== 'resume' && action !== 'next')
  tour.mode = manual ? 'manual' : 'following'
  const facts = input.facts ?? last?.history?.facts
  if (!facts) return schedule(tour, now)
  const history = tour.history = advance(last?.history, facts, now, resume)
  const targets = candidates(history)
  const current = targets.find(t => t.location === tour.intent?.location && t.session === tour.intent.session)
  tour.unavailable = !targets.length || (!!tour.intent && !current)
  if (manual) {
    tour.offerStay = false
    tour.visibility = tour.speech = undefined
    history.changes = []
    history.pending = undefined
    return schedule(tour, now)
  }

  const due = tour.nextChoice !== undefined && elapsed >= tour.nextChoice
  if (tour.visits.length >= 4 && (!current || due || action === 'next')) return end(tour)
  let selected = current
  if (!current || due || action === 'next' || resume) {
    const alternative = choose(targets, tour.visits, elapsed, action === 'next' ? tour.intent?.location : current?.location)
    // Recover the same view without counting a return visit when it is the only one left.
    const recover = current ? undefined : targets.find(t => t.location === tour.visits.at(-1)?.location)
    const next = resume && action === 'resume' && current ? current : alternative ?? recover
    if (next) {
      selected = next
      move(tour, next, resume || next === recover ? 'resumed' : !tour.visits.length ? 'opening' :
        tour.visits.some(v => v.location === next.location) ? 'return' : next.change ? 'change' : 'unseen')
      tour.unavailable = false
    } else if (!current) {
      tour.offerStay = false
      tour.intent = tour.visibility = tour.speech = undefined
      tour.nextChoice = tour.entered = undefined
    } else {
      tour.offerStay = true
      tour.nextChoice = elapsed + DWELL
    }
  }
  if (selected) present(tour, selected, input, last)
  return schedule(tour, now)
}
