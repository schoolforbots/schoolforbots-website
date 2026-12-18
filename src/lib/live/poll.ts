/** Reads every `everyMs` while the tab is visible, and at once when it comes back. */
export function poll(everyMs: number, read: () => Promise<void>): () => void {
  let timer: number | undefined
  let busy = false
  let stopped = false
  let resume = false
  const run = async () => {
    if (stopped) return
    if (busy) {
      resume = true
      return
    }
    busy = true
    window.clearTimeout(timer)
    try {
      await read()
    } finally {
      busy = false
      if (!stopped && !document.hidden) timer = window.setTimeout(() => void run(), resume ? 0 : everyMs)
      resume = false
    }
  }
  const visibility = () => {
    window.clearTimeout(timer)
    if (!document.hidden) void run()
  }
  document.addEventListener('visibilitychange', visibility)
  void run()
  return () => {
    stopped = true
    window.clearTimeout(timer)
    document.removeEventListener('visibilitychange', visibility)
  }
}
