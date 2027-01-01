import { left, MARGIN_MS, moment, since, type Deadline, type Moment } from './clock'
import { environment, type Sample } from './protocol'
import { Failure, read } from './read'

/** Without a good sample. Counted from when the last request was sent, not from its end: one that hangs holds up nothing. */
const EVERY_MS = 2000
/** With one. A little slower, which leaves room for reading again at once when a sample ends early. */
const STEADY_MS = 2450
/** With one source missing a sample lasts a second. Also counted from the sending, or a slow network leaves gaps. */
const BRIEF_MS = 500
/** A beat that comes this much early will do: the next would be a whole beat late. */
const EARLY_MS = 10
/** Sooner than that, but never sooner than this, for a sample that will not last. */
const SOONEST_MS = 500
/** The first time the school is not heard while a sample is still good is made up for early. */
const AGAIN_MS = 1000
/** How long after a sample's end the school is asked for the one that follows. */
const PAST_MS = 50
/** What the school gives a sample, unless something changes sooner. */
const SAMPLE_MS = 5000
/** A sample cut short is not read once more just before its end if it lasts no longer than this. */
const NEAR_END_MS = 2500
/** By itself the page asks three times in this long at most. */
const WINDOW_MS = 5000
const MOST = 3

interface Job {
  sent: Moment
  request: AbortController
}

/** The school was not heard. Anything else is an answer, and one that does not confirm the campus takes it away. */
const unheard = ['network', 'timeout']
/** An answer with nothing newer than what was seen already. It says nothing against that. */
const STALE = 'stale'

/**
 * The campus now, read again before each sample runs out. While the school is not heard, the last sample stays until its
 * own deadline. Once an answer comes that does not confirm the campus, the sample goes at once, and nothing that was
 * asked for earlier can bring it back. Older samples than the one already seen are dropped, so an activity that has ended
 * cannot come back. Requests may overlap; the newest sample wins, whichever request brought it.
 */
export function campusFeed(changed: () => void) {
  /** On their way, in the order they were sent. */
  let jobs: Job[] = []
  let sample: Sample | undefined
  let deadline: Deadline | undefined
  let trouble: string | undefined
  let next: Deadline | undefined
  let last: Moment | undefined
  let limit: Deadline | undefined
  /** When the page last asked by itself, three times at most. */
  let recent: Moment[] = []
  let newest = 0
  let misses = 0
  let running = false
  /** The school answers in another format, as far as is known. Asking again will hardly help. */
  let outdated = false
  /** The school has no observer. Only the viewer asks again. */
  let closed = false

  /** How long the school asked to be left alone, if it did. */
  const wait = () => (limit ? left(limit) : 0)
  /** One source is missing. */
  const brief = () => !!sample && !(sample.sources.class && sample.sources.club)
  const crowded = () => recent.length === MOST && since(recent[0]) < WINDOW_MS
  const due = () => {
    if (closed || wait() > 0) return false
    if (brief()) return since(last!) >= BRIEF_MS - EARLY_MS
    return !!next && left(next) <= 0 && !crowded()
  }

  /** Reads again after `ms`, if that is sooner than planned. */
  function sooner(ms: number) {
    if (!next || left(next) > ms) next = { from: moment(), ms }
  }
  function drop(some: Job[]) {
    jobs = jobs.filter((job) => !some.includes(job))
    for (const { request } of some) request.abort()
  }

  const before = (own: Job) => jobs.slice(0, jobs.indexOf(own))

  async function send() {
    const own: Job = { sent: moment(), request: new AbortController() }
    jobs.push(own)
    last = own.sent
    next = { from: last, ms: EVERY_MS }
    try {
      const { data, sent } = await read('environment', own.request.signal)
      if (!jobs.includes(own)) return
      outdated = closed = false
      const answer = environment(data)
      if (!answer) throw new Failure('invalid')
      if (answer === 'down') throw new Failure('SOURCE_DOWN')
      if (answer.sampledAt < newest) throw new Failure(STALE)
      const until = { from: sent, ms: answer.validUntil - answer.serverNow }
      const rest = left(until)
      if (rest <= MARGIN_MS) {
        // Over before it could be shown: whatever follows it is there right after.
        sooner(Math.max(0, rest + PAST_MS))
        const { sources } = answer
        const same = answer.sampledAt === newest && sample?.sources.class === sources.class && sample.sources.club === sources.club
        throw new Failure(same ? STALE : 'expired')
      }
      sample = answer
      deadline = until
      newest = answer.sampledAt
      misses = 0
      trouble = undefined
      // What was asked for earlier is no longer wanted. What was asked for since may bring a newer one.
      drop(before(own))
      const cut = !brief() && answer.validUntil - answer.sampledAt < SAMPLE_MS
      if (jobs.at(-1) === own) next = { from: sent, ms: STEADY_MS }
      if (cut && rest <= NEAR_END_MS) next = { from: moment(), ms: rest + PAST_MS }
      else sooner(Math.max(SOONEST_MS, rest * 0.6))
    } catch (error) {
      if (!jobs.includes(own)) return
      const { code, wait } = error as Failure
      if (wait) limit = { from: moment(), ms: wait }
      outdated ||= code === 'UNSUPPORTED_FORMAT'
      if (code !== STALE && !unheard.includes(code)) {
        closed = code === 'unsupported'
        sample = deadline = undefined
        drop(before(own))
      }
      if (!sample) trouble = outdated ? 'UNSUPPORTED_FORMAT' : closed ? 'unsupported' : code === STALE ? 'expired' : code
      else if (!misses++) sooner(AGAIN_MS)
    }
    drop([own])
    changed()
  }
  /** Asks without being told to. */
  function poll() {
    if (!brief()) recent = [...recent, moment()].slice(-MOST)
    void send()
  }

  return {
    wait,
    get sample() {
      return sample
    },
    /** Why there is no sample; undefined while the first answer is still coming. */
    get trouble() {
      return trouble
    },
    start() {
      if (running) return
      running = true
      if (wait() <= 0) return poll()
      trouble = 'RATE_LIMITED'
      next = limit
    },
    /** Forgets what is on screen but not how new it was. */
    stop() {
      running = outdated = closed = false
      drop(jobs)
      next = sample = deadline = trouble = undefined
      misses = 0
    },
    /** The viewer does not wait for a request that hangs: it is given up for a new one. */
    retry() {
      if (!running || wait() > 0) return
      drop(jobs)
      closed = false
      if (!sample) trouble = 'retrying'
      void send()
    },
    beat() {
      if (deadline && left(deadline) <= MARGIN_MS) {
        sample = deadline = undefined
        trouble = outdated ? 'UNSUPPORTED_FORMAT' : closed ? 'unsupported' : 'expired'
      }
      if (due()) poll()
    },
  }
}
export type Feed = ReturnType<typeof campusFeed>
