const KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']
/** Keys pressed one after another within this time are one gesture. */
const SETTLE_MS = 200

/**
 * Preview with the native slider. A gesture, by pointer or by keys, freezes the picture when it begins and seeks once,
 * to where it ended: a held key repeats some thirty times a second, and nobody should ask a school that often.
 */
export function bindScrubber(
  input: HTMLInputElement,
  freeze: () => void,
  seek: (value: number) => void,
  signal: AbortSignal,
) {
  let pointer: number | undefined
  let start = 0
  let typing = false
  let settling = 0
  function show(value: number) {
    input.value = String(value)
    const fraction = Number(input.value) / Number(input.max) || 0
    input.style.setProperty('--ui-replay-progress', String(fraction))
    input.setAttribute('aria-valuetext', Math.round(fraction * 100) + '%')
  }
  function release() {
    typing = false
    clearTimeout(settling)
  }
  function settle() {
    if (!typing) return
    clearTimeout(settling)
    settling = window.setTimeout(() => {
      typing = false
      seek(Number(input.value))
    }, SETTLE_MS)
  }
  function finish(cancel: boolean) {
    const id = pointer
    if (id === undefined) return
    pointer = undefined
    if (input.hasPointerCapture(id)) input.releasePointerCapture(id)
    if (cancel) show(start)
    seek(Number(input.value))
  }
  input.addEventListener(
    'pointerdown',
    (event) => {
      if (pointer !== undefined || event.button !== 0 || !event.isPrimary) return
      release()
      start = Number(input.value)
      pointer = event.pointerId
      input.setPointerCapture(pointer)
      freeze()
    },
    { signal },
  )
  input.addEventListener(
    'input',
    () => {
      show(Number(input.value))
      if (pointer === undefined && !typing) seek(Number(input.value))
    },
    { signal },
  )
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    input.addEventListener(
      type,
      (event) => {
        if (pointer === event.pointerId) finish(type !== 'pointerup')
      },
      { signal },
    )
  }
  input.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape') finish(true)
      const { key, altKey, ctrlKey, metaKey } = event
      if (!KEYS.includes(key) || altKey || ctrlKey || metaKey || pointer !== undefined) return
      clearTimeout(settling)
      if (!typing) {
        typing = true
        freeze()
      }
      // The browser moves the slider for the other keys, and says so in an input event.
      if (!key.startsWith('Arrow')) return
      event.preventDefault()
      const direction = ['ArrowLeft', 'ArrowDown'].includes(key) ? -1 : 1
      show(Number(input.value) + direction * Math.max(1, Math.round(Number(input.max) / 100)))
    },
    { signal },
  )
  // On the document: a slider that gets disabled under a held key never hears of its release.
  document.addEventListener('keyup', (event) => KEYS.includes(event.key) && settle(), { signal })
  input.addEventListener('blur', settle, { signal })
  signal.addEventListener('abort', release)
  return {
    /** Follows the clock, except during a gesture. */
    show(value: number) {
      if (pointer === undefined && !typing) show(value)
    },
    /** Forgets keys that have not settled: something else was chosen meanwhile. */
    release,
  }
}
