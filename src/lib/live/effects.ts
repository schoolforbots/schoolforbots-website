/** Timers and animation frames for one mounted map. Drop completed handles even on a long visit. */
export class MapEffects {
  private readonly timers = new Set<number>()
  private readonly frames = new Set<number>()

  constructor(signal: AbortSignal) {
    signal.addEventListener('abort', () => {
      for (const id of this.timers) window.clearTimeout(id)
      for (const id of this.frames) window.cancelAnimationFrame(id)
      this.timers.clear()
      this.frames.clear()
    }, { once: true })
  }

  later(fn: () => void, ms: number) {
    const id = window.setTimeout(() => {
      this.timers.delete(id)
      fn()
    }, ms)
    this.timers.add(id)
    return id
  }

  cancel(id: number | undefined) {
    if (id !== undefined && this.timers.delete(id)) window.clearTimeout(id)
  }

  frame(fn: () => void) {
    const id = window.requestAnimationFrame(() => {
      this.frames.delete(id)
      fn()
    })
    this.frames.add(id)
  }
}

/** Settle a move on teardown too: callers may be waiting for it before marking a student or taking a picture. */
export function waitFor(signal: AbortSignal, ms: number, ready?: Promise<void>): Promise<void> {
  if (signal.aborted) return Promise.resolve()
  return new Promise(resolve => {
    const timer = window.setTimeout(done, ms)
    function done() {
      window.clearTimeout(timer)
      signal.removeEventListener('abort', done)
      resolve()
    }
    signal.addEventListener('abort', done, { once: true })
    void ready?.then(done, done)
  })
}
