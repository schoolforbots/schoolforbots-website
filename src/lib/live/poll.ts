/** Reads every `everyMs` while the tab is visible, and at once when it comes back. */
export function poll(everyMs: number, read: () => Promise<void>): void {
  let timer: number | undefined
  let busy = false
  const run = async () => {
    if (busy) return
    busy = true
    window.clearTimeout(timer)
    try {
      await read()
    } finally {
      busy = false
      timer = window.setTimeout(() => void (document.hidden ? undefined : run()), everyMs)
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void run()
  })
  void run()
}
