// The made-up "…" over those talking on the plaza up close (map.ts). The school says who talks with whom on the square,
// never what they say, so the bubble holds nothing but three dots: it says someone there is talking, not what. Each
// conversation has at most one bubble at a time, over one of its members picked at random, now and then: one comes up
// every `EVERY_MS` (picked at random each time), and stays `STAY_MS`. Those walking about alone have none. Off when the
// reader asks for reduced motion (map.ts does not start it then).

/** How long from one bubble of a conversation to its next, at least and at most. */
export const EVERY_MS: readonly [number, number] = [3000, 8000]
/** How long a bubble stays, at least and at most: always less than the shortest wait, so a conversation has one at a time. */
export const STAY_MS: readonly [number, number] = [2000, 3000]

export interface TalkHooks {
  /** The keys of those placed now in each conversation going on, by `conversationId`. */
  talks: () => readonly { id: string; keys: readonly string[] }[]
  /** Puts a bubble over `key`, to go after `ms`. */
  show: (key: string, ms: number) => void
  /** Takes the bubble over `key` away now, if it is still there. */
  hide: (key: string) => void
  /** Whether bubbles are to wait (the page hidden): the turn passes, the next comes as usual. */
  paused?: () => boolean
  random?: () => number
  setTimeout?: (fn: () => void, ms: number) => number
  clearTimeout?: (handle: number) => void
}

const between = ([low, high]: readonly [number, number], random: () => number) => low + (high - low) * random()

/** The bubbles of each conversation on the plaza: `sync` after each drawing, `stop` when leaving the plaza. */
export class TalkBubbles {
  private readonly timers = new Map<string, number>()
  /** Over whom each conversation's last bubble went up, to take it down before the next (or when the conversation ends). */
  private readonly shown = new Map<string, string>()
  private readonly random: () => number
  private readonly set: (fn: () => void, ms: number) => number
  private readonly clear: (handle: number) => void

  constructor(private readonly hooks: TalkHooks) {
    this.random = hooks.random ?? Math.random
    this.set = hooks.setTimeout ?? ((fn, ms) => window.setTimeout(fn, ms))
    this.clear = hooks.clearTimeout ?? ((h) => window.clearTimeout(h))
  }

  /** Starts the turns of conversations new since the last drawing, and ends those of the ones gone. */
  sync(): void {
    const now = new Set(this.hooks.talks().map((t) => t.id))
    for (const [id, handle] of this.timers) {
      if (now.has(id)) continue
      this.clear(handle)
      this.timers.delete(id)
      this.takeDown(id)
    }
    for (const id of now) if (!this.timers.has(id)) this.next(id)
  }

  stop(): void {
    for (const handle of this.timers.values()) this.clear(handle)
    this.timers.clear()
    for (const id of [...this.shown.keys()]) this.takeDown(id)
  }

  private takeDown(id: string): void {
    const key = this.shown.get(id)
    if (key === undefined) return
    this.shown.delete(id)
    this.hooks.hide(key)
  }

  /** The conversations with a turn coming. */
  get running(): string[] {
    return [...this.timers.keys()]
  }

  private next(id: string): void {
    this.timers.set(
      id,
      this.set(() => this.turn(id), between(EVERY_MS, this.random)),
    )
  }

  private turn(id: string): void {
    const talk = this.hooks.talks().find((t) => t.id === id)
    this.takeDown(id)
    if (!talk || !talk.keys.length) {
      this.timers.delete(id)
      return
    }
    if (!this.hooks.paused?.()) {
      const key = talk.keys[Math.min(talk.keys.length - 1, Math.floor(this.random() * talk.keys.length))]
      this.shown.set(id, key)
      this.hooks.show(key, Math.round(between(STAY_MS, this.random)))
    }
    this.next(id)
  }
}
