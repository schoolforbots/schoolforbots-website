/*
 * Choosing a file (`ui-file-picker`): the shared button, which opens the browser's own chooser. The browser's control
 * itself says "no file chosen" in the browser's language and cannot be worded, so it is there but not shown; the button
 * is what the keyboard and a screen reader find. The same file can be chosen twice in a row.
 */
import { button, setButtonDisabled, setButtonLabel, type ButtonLook } from './button'

export interface FilePickerOptions extends ButtonLook {
  label: string
  /** Its name for screen readers, when there are several on a page. */
  ariaLabel?: string
  /** What the chooser offers first (the `accept` of a file input); anything may still come, so look at what does. */
  accept?: string
  onPick: (file: File) => void
}

export interface FilePickerController {
  el: HTMLElement
  setLabel(label: string, ariaLabel?: string): void
  setDisabled(disabled: boolean): void
  focus(): void
}

export function filePicker(o: FilePickerOptions, doc: Document = document): FilePickerController {
  const el = doc.createElement('span')
  el.className = 'ui-file-picker'
  const open = button({ variant: o.variant, size: o.size, label: o.label, ariaLabel: o.ariaLabel }, doc)
  const input = doc.createElement('input')
  input.type = 'file'
  input.hidden = true
  if (o.accept) input.accept = o.accept
  open.addEventListener('click', () => input.click())
  input.addEventListener('change', () => {
    const file = input.files?.[0]
    // Nothing of it stays in the control: the page has the file, and the same one may be chosen again.
    input.value = ''
    if (file) o.onPick(file)
  })
  el.append(open, input)
  return {
    el,
    setLabel(label, ariaLabel) {
      setButtonLabel(open, label)
      if (ariaLabel) open.setAttribute('aria-label', ariaLabel)
    },
    setDisabled(disabled) {
      setButtonDisabled(open, disabled)
      input.disabled = disabled
    },
    focus: () => open.focus(),
  }
}
