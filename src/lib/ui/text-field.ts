/*
 * A question answered in words (`ui-text-field`): a box of several lines that grows with the text, under its label,
 * with how much is written. Styles: components/ui/choices.css (the questions of one form look alike). Made in the
 * browser only, like choices.ts.
 *
 * There is no `maxlength`: it cuts a pasted text short without a word. The page counts, says so (`count`), and refuses.
 */
import { askedWords, errorLine } from './choices'

export interface TextFieldOptions {
  /** The field's own name on the page, and the start of its ids. */
  name: string
  title: string
  number?: number
  note?: string
  hint?: string
  rows?: number
  /** How much is written, and whether it is too much. */
  count?: (text: string) => { words: string; over: boolean }
  onInput?: () => void
}

export interface TextFieldController {
  el: HTMLElement
  value(): string
  setValue(text: string): void
  setError(text: string | null): void
  focus(): void
  /** No more writing; the text can still be read and copied. */
  lock(): void
}

export function textField(o: TextFieldOptions, doc: Document = document): TextFieldController {
  const el = doc.createElement('div')
  el.className = 'ui-text-field'
  const label = doc.createElement('label')
  label.className = 'ui-asked'
  label.htmlFor = o.name
  label.append(...askedWords(o, doc))
  const box = doc.createElement('textarea')
  box.id = o.name
  box.name = o.name
  box.rows = o.rows ?? 5
  box.className = 'ui-text-field__box'

  const under = doc.createElement('div')
  under.className = 'ui-text-field__under'
  const describedBy: string[] = []
  const line = (id: string, className: string, text: string) => {
    const p = doc.createElement('p')
    p.id = `${o.name}-${id}`
    p.className = className
    p.textContent = text
    describedBy.push(p.id)
    under.append(p)
    return p
  }
  if (o.hint) line('hint', 'ui-asked__hint', o.hint)
  const counted = o.count ? line('count', 'ui-text-field__count', '') : null
  const error = errorLine(`${o.name}-error`, doc)
  describedBy.push(error.id)
  box.setAttribute('aria-describedby', describedBy.join(' '))
  el.append(label, box, under, error)

  const recount = () => {
    if (!counted) return
    const { words, over } = o.count!(box.value)
    counted.textContent = words
    counted.toggleAttribute('data-over', over)
  }
  box.addEventListener('input', () => {
    recount()
    o.onInput?.()
  })
  recount()

  return {
    el,
    value: () => box.value,
    setValue(text) {
      box.value = text
      recount()
    },
    setError(text) {
      error.textContent = text ?? ''
      el.toggleAttribute('data-invalid', text !== null)
      if (text === null) box.removeAttribute('aria-invalid')
      else box.setAttribute('aria-invalid', 'true')
    },
    focus: () => box.focus(),
    lock() {
      box.readOnly = true
    },
  }
}
