/** A moment by both clocks. The monotonic one may stand still while the device sleeps; the system one may be set back. */
export interface Moment {
  mono: number
  wall: number
}
export const moment = (): Moment => ({ mono: performance.now(), wall: Date.now() })

/** Time since then, by whichever clock ran further, so sleep can never make a permission last longer. */
export const since = (m: Moment) => Math.max(performance.now() - m.mono, Date.now() - m.wall)

export interface Deadline {
  from: Moment
  ms: number
}
/** Milliseconds until the deadline; negative once it has passed. */
export const left = (d: Deadline) => d.ms - since(d.from)

/** Clear this long before a deadline, so nothing is still on screen when it comes. */
export const MARGIN_MS = 100

const BEAT_MS = 50
/** The clocks disagreeing by more than this, or no beat for GAP_MS, means the device slept or its clock was set. */
const JUMP_MS = 1000
const GAP_MS = 5000
/** A stalled beat does not skip over what nobody could see. */
const LONGEST_MS = 250

/** Calls `beat` with the time that passed. `jumped` says that what is on screen can no longer be trusted. */
export function heartbeat(beat: (elapsed: number, jumped: boolean) => void): () => void {
  let last = moment()
  const timer = window.setInterval(() => {
    const now = moment()
    const mono = now.mono - last.mono
    const wall = now.wall - last.wall
    last = now
    beat(Math.min(mono, LONGEST_MS), Math.abs(wall - mono) > JUMP_MS || mono > GAP_MS)
  }, BEAT_MS)
  return () => clearInterval(timer)
}
