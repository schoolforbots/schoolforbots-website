// A logout belongs to the cookie shared by all windows. A distinct key per attempt
// avoids a read/modify/write race between windows. It carries no family or session data.
const PREFIX = 'sfb-signing-out:'
type Result = 'logout' | 'refused' | 'unknown'
type Signal = { key: string; value: string }

export function logoutBarrier(
  protect: () => void,
  settled: (signedOut: boolean) => void,
  broadcast: (signal: Signal) => void,
) {
  const pending = new Map<string, number>()
  const uncertain = new Set<string>()
  const stored = new Set<string>()

  function finish(key: string, result: Result) {
    window.clearTimeout(pending.get(key))
    pending.delete(key)
    if (result === 'unknown') uncertain.add(key)
    else uncertain.delete(key)
  }

  function start(key: string, until: number) {
    if (pending.has(key) || uncertain.has(key)) return
    protect()
    // A closed or frozen sender may never deliver the result. Time alone cannot
    // restore a signed-in view, even if the old cookie happens to still work.
    pending.set(key, window.setTimeout(() => {
      finish(key, 'unknown')
      settled(false)
    }, Math.max(0, until - Date.now())))
  }

  function receive({ key, value }: Signal, fromStorage = false) {
    if (!key.startsWith(PREFIX)) return
    if (fromStorage) stored.add(key)
    if (Number.isFinite(Number(value))) {
      start(key, Number(value))
    } else if (value === 'logout' || value === 'refused' || value === 'unknown') {
      finish(key, value)
      settled(value === 'logout')
    }
  }

  // Also covers a window opened, refreshed or restored during somebody else's request.
  function sync() {
    try {
      for (const key of stored) {
        if (localStorage.getItem(key) !== null) continue
        finish(key, 'refused')
        stored.delete(key)
      }
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i)
        if (!key?.startsWith(PREFIX)) continue
        stored.add(key)
        const value = localStorage.getItem(key)
        if (value === 'unknown' || (value && Number(value) <= Date.now())) {
          if (!pending.has(key)) uncertain.add(key)
        } else if (value && Number.isFinite(Number(value))) start(key, Number(value))
      }
    } catch { /* BroadcastChannel still reaches windows with storage disabled. */ }
  }

  function send(key: string, value: string) {
    try {
      localStorage.setItem(key, value)
      stored.add(key)
      if (value === 'logout' || value === 'refused') localStorage.removeItem(key)
    } catch {
      broadcast({ key, value })
    }
  }

  function begin(timeout: number) {
    const key = PREFIX + crypto.randomUUID()
    const until = Date.now() + timeout + 1000
    start(key, until)
    send(key, String(until))
    return (result: Result) => {
      finish(key, result)
      send(key, result)
    }
  }

  // Only a new sign-in or a confirmed absence of the old session ends uncertainty.
  function verified() {
    for (const key of uncertain) {
      try { localStorage.removeItem(key) } catch { /* In memory only. */ }
    }
    uncertain.clear()
  }

  // In a window without storage, a successful new sign-in also arrives by channel.
  // Never remove a newer, unrelated marker written to storage by another window.
  function acceptSignIn() {
    for (const key of uncertain) if (!stored.has(key)) uncertain.delete(key)
  }

  return { begin, receive, sync, verified, acceptSignIn, pending: () => pending.size > 0, uncertain: () => uncertain.size > 0 }
}
