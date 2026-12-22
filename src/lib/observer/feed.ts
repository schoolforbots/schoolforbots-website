import { left, MARGIN_MS, moment, since, type Deadline } from './clock'
import { environment, type Sample } from './protocol'
import { Failure, read } from './read'

const SOONEST_MS = 500
const LATEST_MS = 2000
/** After this many misses in a row the school is likely down for a while: ask less often. */
const PATIENCE = 10

/**
 * The campus now, read again before each sample runs out. A failed read changes nothing while the last sample is
 * good: only its own deadline takes it away. Older samples than the one already seen are dropped, so an activity that
 * has ended cannot come back.
 */
export function campusFeed(changed: () => void) {
  let request: AbortController | undefined
  let sample: Sample | undefined
  let deadline: Deadline | undefined
  let trouble: string | undefined
  let next: Deadline | undefined
  let limit: Deadline | undefined
  let newest = 0
  let misses = 0
  let running = false
  /** The school answers in another format, as far as is known. Asking again will hardly help. */
  let outdated = false

  /** How long the school asked to be left alone, if it did. */
  const wait = () => (limit ? left(limit) : 0)

  async function poll() {
    const own = (request = new AbortController())
    next = undefined
    let delay: number
    try {
      const { data, sent } = await read('environment', own.signal)
      if (request !== own) return
      outdated = false
      const answer = environment(data)
      if (!answer) throw new Failure('invalid')
      if (answer === 'down') throw new Failure('SOURCE_DOWN')
      const until = { from: sent, ms: answer.validUntil - answer.serverNow }
      if (answer.sampledAt < newest || left(until) <= MARGIN_MS) throw new Failure('late')
      sample = answer
      deadline = until
      newest = answer.sampledAt
      misses = 0
      trouble = undefined
      delay = Math.min(LATEST_MS, Math.max(SOONEST_MS, left(until) / 2))
    } catch (error) {
      if (request !== own) return
      const { code, wait } = error as Failure
      misses++
      if (wait) limit = { from: moment(), ms: wait }
      outdated ||= code === 'UNSUPPORTED_FORMAT'
      if (!sample) trouble = outdated ? 'UNSUPPORTED_FORMAT' : code
      delay = Math.max(wait, code === 'late' ? SOONEST_MS : misses > PATIENCE ? 10_000 : misses === 1 ? 1000 : LATEST_MS)
      if (code === 'unsupported') delay = Infinity
    }
    request = undefined
    next = { from: moment(), ms: delay }
    changed()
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
      void poll()
    },
    /** Forgets what is on screen but not how new it was. */
    stop() {
      running = outdated = false
      request?.abort()
      request = next = sample = deadline = trouble = undefined
      misses = 0
    },
    retry() {
      if (!running || request || wait() > 0) return
      if (!sample) trouble = undefined
      void poll()
    },
    beat() {
      if (deadline && left(deadline) <= MARGIN_MS) {
        sample = deadline = undefined
        trouble = outdated ? 'UNSUPPORTED_FORMAT' : 'expired'
      }
      if (next && since(next.from) >= next.ms) void poll()
    },
  }
}
export type Feed = ReturnType<typeof campusFeed>
