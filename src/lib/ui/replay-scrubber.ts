/** Preview with the native slider. Only commit a pointer gesture on release. */
export function bindScrubber(
  input: HTMLInputElement,
  freeze: () => void,
  seek: (value: number) => void,
  signal: AbortSignal,
) {
  let pointer: number | undefined
  let start = 0
  function show(value: number) {
    input.value = String(value)
    const fraction = Number(input.value) / Number(input.max) || 0
    input.style.setProperty('--ui-replay-progress', String(fraction))
    input.setAttribute('aria-valuetext', Math.round(fraction * 100) + '%')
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
      if (pointer === undefined) seek(Number(input.value))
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
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
      event.preventDefault()
      const direction = ['ArrowLeft', 'ArrowDown'].includes(event.key) ? -1 : 1
      show(Number(input.value) + direction * Math.max(1, Math.round(Number(input.max) / 100)))
      seek(Number(input.value))
    },
    { signal },
  )
  return (value: number) => {
    if (pointer === undefined) show(value)
  }
}
