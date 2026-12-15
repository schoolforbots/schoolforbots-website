// Copying a short text (a QQ group number, a link) with a button.

/** Copies `text`: the clipboard where the browser offers it, else a selection copied the old way. Whether it worked. */
export async function copyText(text: string, doc: Document = document): Promise<boolean> {
  try {
    if (doc.defaultView?.navigator.clipboard?.writeText) {
      await doc.defaultView.navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Refused: try the old way.
  }
  const area = doc.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.opacity = '0'
  doc.body.append(area)
  area.select()
  let ok = false
  try {
    ok = doc.execCommand('copy')
  } catch {
    ok = false
  }
  area.remove()
  return ok
}

export const COPIED_MS = 1600

/**
 * Shows the copy buttons under `scope` and makes them work: each `[data-copy]` button copies its `data-copy` and says
 * 已复制 for a moment in its `[data-copy-label]`. The buttons start hidden, so without script only the text shows,
 * to select by hand. A button is enhanced once.
 */
export function enhanceCopyButtons(scope: ParentNode = document): void {
  const doc = scope instanceof Document ? scope : (scope as Node).ownerDocument ?? document
  for (const button of scope.querySelectorAll<HTMLButtonElement>('button[data-copy]')) {
    if (button.dataset.copyReady !== undefined) continue
    button.dataset.copyReady = ''
    button.hidden = false
    const label = button.querySelector<HTMLElement>('[data-copy-label]')
    const words = label?.textContent ?? ''
    let timer: ReturnType<typeof setTimeout> | undefined
    button.addEventListener('click', async () => {
      const ok = await copyText(button.dataset.copy ?? '', doc)
      if (!ok || !label) return
      label.textContent = '已复制'
      clearTimeout(timer)
      timer = setTimeout(() => (label.textContent = words), COPIED_MS)
    })
  }
}
