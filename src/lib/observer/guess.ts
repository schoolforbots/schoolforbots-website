import { left, MARGIN_MS, moment, type Deadline, type Moment } from './clock'
import { frame, refusal, restored, type Episode, type Frame, type Group, type Segment } from './protocol'
import { Failure, read } from './read'
import type { Scene } from './view'

/** A frame with less than this left is not put on screen: a slow paint could show it too late. */
const FIRST_PAINT_MS = 300
/** Such a permission is waited out, and this much more, before asking again: by then the school knows whether it is over. */
const PAST_MS = 50
const MOST_BRIEF = 3
/** Moving on to the next part of a drawing needs this much, or the permission is renewed first. */
const CROSS_MS = 1000
const AGAIN_MS = 250

export type Ending = 'watched' | 'left' | 'withdrawn' | 'expired'
interface Place {
  group: Group
  segment: Segment
}

/**
 * The guessing program. One permission covers the drawing and its words; only `frame` renews it. A refusal wins over
 * any success, and a refused drawing never comes back in this program. The answer is asked for only when its part
 * begins.
 */
export function guessProgram(
  episode: Episode,
  sent: Moment,
  hooks: { playing(): boolean; changed(): void; finished(how: Ending): void },
) {
  const whole: Deadline = { from: sent, ms: episode.windowEndsAt - episode.serverNow }
  const denied = new Set<string>()
  let groups = episode.groups
  let position = 0
  let shown: (Place & { frame: Frame; lease: Deadline; renew: Deadline }) | undefined
  /** Where the clock waits for the next part of the same drawing. */
  let target: Place | undefined
  /** The permission was already renewed for the sake of `target`. */
  let renewed = false
  /** No new attempt before this, after a lost connection. */
  let again: Deadline | undefined
  /** The last permission was too short to show anything. What to ask for again, and when. */
  let later: { place: Place; brief: number; at: Deadline } | undefined
  let job: AbortController | undefined
  let held = false
  let dragging = false
  let suspended = false
  let stale = false
  let over = false
  /** The whole program has ended for everyone, by its own clock or by the school's word. */
  let ended = false
  let skipped = false
  let checking = false
  let fault: Failure | undefined
  let faultAt: Moment | undefined

  const at = (ms: number): Place | undefined => {
    const group = groups.find((g) => ms >= g.startMs && ms < g.endMs)
    const segment = group?.segments.find((s) => ms >= s.startMs && ms < s.endMs)
    return group && segment && { group, segment }
  }
  const after = (ms: number) => groups.find((g) => g.startMs > ms)?.startMs

  const wait = () => (fault?.wait && faultAt ? left({ from: faultAt, ms: fault.wait }) : 0)

  function clear() {
    job?.abort()
    job = shown = target = again = later = undefined
    held = renewed = false
    fault = undefined
  }
  function finish(how: Ending) {
    clear()
    over = true
    dragging = false
    ended ||= how === 'expired'
    checking = skipped = false
    position = episode.durationMs
    hooks.finished(how)
  }
  function fail(error: Failure) {
    clear()
    checking = false
    fault = error
    faultAt = moment()
    hooks.changed()
  }

  /** Goes to a position. A withdrawn drawing is skipped while playing, and left as a plain notice while paused. */
  function go(ms: number): void {
    clear()
    over = false
    position = Math.min(episode.durationMs, Math.max(0, Math.round(ms)))
    if (position === episode.durationMs) return finish('watched')
    const place = at(position)
    if (place) void ask(place, 'show')
    else if (hooks.playing()) return skip()
    else held = true
    hooks.changed()
  }
  function skip() {
    const next = after(position)
    if (next === undefined) return finish('withdrawn')
    skipped = true
    go(next)
  }

  function deny(group: Group, next?: number | null) {
    denied.add(group.groupId)
    groups = groups.filter((g) => {
      const passed = next !== undefined && g.startMs > group.startMs && (next === null || g.startMs < next)
      return !denied.has(g.groupId) && !passed
    })
    if (over || dragging || suspended || position < group.startMs || position >= group.endMs) return hooks.changed()
    clear()
    checking = false
    if (hooks.playing()) return skip()
    held = true
    hooks.changed()
  }

  /** Any answer but success. While a drawing is still allowed on screen, a lost connection is only tried again. */
  function refused(error: unknown, group: Group | undefined, quiet: boolean) {
    const failure = error instanceof Failure ? error : new Failure('invalid')
    const { code, body } = failure
    if (code === 'EPISODE_EXPIRED' || code === 'REVISION_CHANGED') return finish('expired')
    if (code === 'CONTENT_UNAVAILABLE' && group) {
      const verdict = refusal(body, episode, group)
      if (verdict) return deny(group, verdict.nextMs)
      // Refused all the same, though the answer does not say how far. Never show it again.
      denied.add(group.groupId)
      groups = groups.filter((g) => !denied.has(g.groupId))
      return fail(new Failure('invalid'))
    }
    if (quiet && shown && (code === 'network' || code === 'timeout')) {
      shown.renew = again = { from: moment(), ms: AGAIN_MS }
      return
    }
    fail(failure)
  }

  async function ask(place: Place, why: 'show' | 'renew', brief = 0): Promise<void> {
    const own = (job = new AbortController())
    const { group, segment } = place
    let data: Frame
    let lease: Deadline
    try {
      const answer = await read('frame', own.signal, episode, segment.startMs)
      if (!frame(answer.data, episode, group, segment)) throw new Failure('invalid')
      data = answer.data
      lease = { from: answer.sent, ms: data.validUntil - data.serverNow }
    } catch (error) {
      if (job === own) {
        job = undefined
        return refused(error, group, !!shown)
      }
      // A refusal that comes after moving on still counts for its own drawing.
      const { code, body } = error as Failure
      if (code === 'CONTENT_UNAVAILABLE') deny(group, refusal(body, episode, group)?.nextMs)
      return
    }
    if (job !== own) return
    job = undefined
    const renew = { from: lease.from, ms: Math.max(AGAIN_MS, data.renewAfterMs) }
    if (why === 'renew' && shown) {
      shown = { ...shown, lease, renew }
      return
    }
    if (left(lease) < FIRST_PAINT_MS) {
      if (brief + 1 === MOST_BRIEF) return fail(new Failure('POLICY_UNKNOWN'))
      later = { place, brief: brief + 1, at: { from: lease.from, ms: lease.ms + PAST_MS } }
      return
    }
    shown = { group, segment, frame: data, lease, renew }
    target = undefined
    checking = renewed = false
    hooks.changed()
  }

  async function restore() {
    clear()
    over = false
    const own = (job = new AbortController())
    hooks.changed()
    try {
      const { data } = await read('current', own.signal, episode)
      if (job !== own) return
      const again = restored(data, episode)
      if (!again) throw new Failure('invalid')
      job = undefined
      groups = again.groups.filter((g) => !denied.has(g.groupId))
      if (!groups.length) return finish('withdrawn')
      go(position)
    } catch (error) {
      if (job !== own) return
      job = undefined
      refused(error, undefined, false)
    }
  }

  function beat(elapsed: number) {
    if (dragging || suspended || over) return
    if (left(whole) <= MARGIN_MS) return finish('expired')
    if (shown && left(shown.lease) <= MARGIN_MS) {
      // Off the screen first. Then ask once more, and say so meanwhile.
      go(position)
      checking = !!job
      return hooks.changed()
    }
    if (later) {
      if (left(later.at) > 0) return
      const { place, brief } = later
      later = undefined
      return void ask(place, 'show', brief)
    }
    if (!shown) return
    if (target) {
      if (job || (again && left(again) > 0)) return
      if (renewed || left(shown.lease) >= CROSS_MS) return void ask(target, 'show')
      renewed = true
      return void ask(shown, 'renew')
    }
    if (!job && left(shown.renew) <= 0) void ask(shown, 'renew')
    if (!hooks.playing()) return
    position = Math.min(shown.segment.endMs, position + elapsed)
    if (position < shown.segment.endMs) return
    skipped = false
    if (position === episode.durationMs) return finish('watched')
    const next = at(position)
    if (next?.group === shown.group) target = next
    else go(position)
  }

  return {
    beat,
    begin: () => go(0),
    /** While the scrubber is held nothing is shown, not even after a reconnection. */
    hold() {
      dragging = true
      clear()
      over = checking = skipped = false
    },
    seek(ms: number) {
      dragging = false
      checking = skipped = false
      const fresh = !stale
      stale = false
      position = Math.min(episode.durationMs, Math.max(0, Math.round(ms)))
      // While suspended nothing is asked for: waking goes on from here.
      if (suspended) return
      if (ended || left(whole) <= MARGIN_MS) return finish('expired')
      if (fresh) return go(position)
      void restore()
    },
    /** Pressing continue: over the notice of a withdrawn drawing it moves on, otherwise the clock just runs. */
    resume() {
      if (held) skip()
    },
    suspend() {
      suspended = true
      clear()
    },
    wake() {
      suspended = false
      if (dragging) stale = true
      else if (left(whole) <= MARGIN_MS) finish('expired')
      else void restore()
    },
    retry() {
      if (wait() <= 0) void restore()
    },
    exit: () => finish('left'),
    expired: () => ended || left(whole) <= MARGIN_MS,
    /** How long the school asked to be left alone, if it did. */
    wait,
    get position() {
      return position
    },
    get dragging() {
      return dragging
    },
    get fault() {
      return fault?.code
    },
    /** A notice stands in for a withdrawn drawing. */
    get held() {
      return held
    },
    get checking() {
      return checking
    },
    /** Whether anything is left to go back to. */
    get playable() {
      return groups.length > 0
    },
    scene(): Scene {
      if (dragging) return { message: '松开后显示这一段。' }
      if (held) {
        const more = after(position) !== undefined
        return { message: `这幅画现在不可用。点“继续”${more ? '看下一幅' : '回到校园现场'}，或退出导览。` }
      }
      if (!shown) return checking ? { message: '许可到期了，正在重新确认这幅画。' } : { loading: true }
      const { phase, caption, answer } = shown.frame
      const picture = { kind: 'art' as const, frame: shown.frame }
      if (phase === 'reveal') return { picture, title: `答案是${answer}`, line: caption }
      if (phase === 'question') return { picture, title: caption, line: '先猜一猜，答案稍后自动揭晓。' }
      return { picture, title: caption, line: skipped ? '刚才那幅已不可用，来看这一幅。' : '这是美术社同学画的，先仔细看看。' }
    },
  }
}
export type Guess = ReturnType<typeof guessProgram>
