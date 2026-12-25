/*
 * A button for what cannot be undone (`ui-confirm`): pressed, it gives way to the question and two answers in the same
 * place, and only the first does it. Styles: components/ui/confirm-button.css, imported by the page that uses it.
 *
 * In place rather than in a dialog over the page, so what it is about stays in sight. The focus goes to the way out
 * (the second answer), so that pressing Enter twice does nothing; Escape is the same as it, and the focus comes back to
 * the button.
 */
import { button, setButtonBusy, setButtonDisabled } from './button'

export interface ConfirmButtonOptions {
  label: string
  ariaLabel?: string
  /** The question, with what comes of it. */
  ask: string
  yes: string
  no: string
  /** Does it. The first answer is at work until it settles; then the button is there again. */
  onConfirm: () => Promise<unknown> | void
}

export function confirmButton(o: ConfirmButtonOptions, doc: Document = document): HTMLElement {
  const el = doc.createElement('div')
  el.className = 'ui-confirm'
  const open = button({ variant: 'quiet', size: 'sm', label: o.label, ariaLabel: o.ariaLabel }, doc)
  const box = doc.createElement('div')
  box.className = 'ui-confirm__box'
  box.setAttribute('role', 'group')
  box.setAttribute('aria-label', o.ask)
  box.hidden = true
  const ask = doc.createElement('p')
  ask.className = 'ui-confirm__ask'
  ask.textContent = o.ask
  const yes = button({ variant: 'primary', size: 'sm', label: o.yes }, doc)
  const no = button({ variant: 'secondary', size: 'sm', label: o.no }, doc)
  const answers = doc.createElement('div')
  answers.className = 'ui-confirm__answers'
  answers.append(yes, no)
  box.append(ask, answers)
  el.append(open, box)

  let busy = false
  const show = (asking: boolean) => {
    open.hidden = asking
    box.hidden = !asking
  }
  const back = () => {
    show(false)
    open.focus()
  }
  open.addEventListener('click', () => {
    show(true)
    no.focus()
  })
  no.addEventListener('click', back)
  box.addEventListener('keydown', (e) => {
    if ((e as KeyboardEvent).key === 'Escape' && !busy) back()
  })
  yes.addEventListener('click', async () => {
    if (busy) return
    busy = true
    setButtonBusy(yes, true)
    setButtonDisabled(no, true)
    try {
      await o.onConfirm()
    } finally {
      busy = false
      setButtonBusy(yes, false)
      setButtonDisabled(no, false)
      show(false)
    }
  })
  return el
}
