/*
 * A question with options to choose from (`ui-choices`): one (radio buttons) or several (checkboxes), each option a
 * whole row to press. Styles: components/ui/choices.css, imported by the page that uses it. Made in the browser only,
 * from what the school sends, so there is no .astro of it.
 *
 * The browser's own controls in a <fieldset>, its <legend> the question: screen readers say both, and the keyboard
 * works as in any form (Tab to the question, arrows among radio buttons, Space for a checkbox). For switching what a
 * page shows, use the switch (segmented.ts) instead.
 *
 * - `exclusive`: an option that goes with no other: choosing it unticks the others, and the other way round.
 * - `clearLabel`: a button beside the question, there while something is chosen, that goes back to nothing chosen
 *   (radio buttons cannot be unticked). The focus then goes to the first option.
 */
import { button } from './button'

export interface Choice {
  value: string
  label: string
  exclusive?: boolean
}

export interface ChoicesOptions {
  /** The question's own name on the page: the controls' `name`, and the start of its ids. */
  name: string
  title: string
  /** A small number before the question. */
  number?: number
  /** A few words after the question ("必填"). */
  note?: string
  hint?: string
  multiple?: boolean
  choices: Choice[]
  clearLabel?: string
  /** The reader chose, or cleared. */
  onChange?: () => void
}

export interface ChoicesController {
  el: HTMLFieldSetElement
  /** The values chosen, in the options' order. */
  values(): string[]
  select(values: string[]): void
  /** Says what is wrong beside the question, aloud too; null takes it away. */
  setError(text: string | null): void
  /** To the option chosen, or the first. */
  focus(): void
  /** Nothing more can be chosen; what is chosen stays to be read. */
  lock(): void
}

/** The question's words, the same for a <legend> and a <label>: its number, itself, and a note. */
export function askedWords(p: { title: string; number?: number; note?: string }, doc: Document = document): Node[] {
  const span = (className: string, text: string) => {
    const s = doc.createElement('span')
    s.className = className
    s.textContent = text
    return s
  }
  const out: Node[] = []
  if (p.number !== undefined) out.push(span('ui-asked__number', String(p.number)), doc.createTextNode(' '))
  out.push(span('ui-asked__title', p.title))
  if (p.note) out.push(doc.createTextNode(' '), span('ui-asked__note', p.note))
  return out
}

/** The place for what is wrong: always there, so that screen readers say what is put in it. */
export function errorLine(id: string, doc: Document = document): HTMLElement {
  const p = doc.createElement('p')
  p.id = id
  p.className = 'ui-asked__error'
  p.setAttribute('role', 'alert')
  return p
}

export function choices(o: ChoicesOptions, doc: Document = document): ChoicesController {
  const el = doc.createElement('fieldset')
  el.className = 'ui-choices'
  const legend = doc.createElement('legend')
  legend.className = 'ui-asked'
  legend.append(...askedWords(o, doc))
  el.append(legend)

  const error = errorLine(`${o.name}-error`, doc)
  const describedBy = [error.id]
  if (o.hint) {
    const hint = doc.createElement('p')
    hint.id = `${o.name}-hint`
    hint.className = 'ui-asked__hint'
    hint.textContent = o.hint
    describedBy.unshift(hint.id)
    el.append(hint)
  }
  el.setAttribute('aria-describedby', describedBy.join(' '))

  const list = doc.createElement('div')
  list.className = 'ui-choices__list'
  const inputs = o.choices.map((c) => {
    const row = doc.createElement('label')
    row.className = 'ui-choices__option'
    const input = doc.createElement('input')
    input.type = o.multiple ? 'checkbox' : 'radio'
    input.name = o.name
    input.value = c.value
    const words = doc.createElement('span')
    words.textContent = c.label
    row.append(input, words)
    list.append(row)
    return input
  })

  const clear = o.clearLabel ? (button({ variant: 'quiet', size: 'sm', label: o.clearLabel, ariaLabel: `${o.clearLabel}：${o.title}`, className: 'ui-choices__clear' }, doc) as HTMLButtonElement) : null
  let locked = false
  const showClear = () => {
    if (clear) clear.hidden = locked || !inputs.some((i) => i.checked)
  }
  const focus = () => (inputs.find((i) => i.checked) ?? inputs[0])?.focus()
  const alone = (i: number) => o.choices[i].exclusive === true

  inputs.forEach((input, i) =>
    input.addEventListener('change', () => {
      if (o.multiple && input.checked) {
        inputs.forEach((other, j) => {
          if (j !== i && (alone(i) || alone(j))) other.checked = false
        })
      }
      showClear()
      o.onChange?.()
    }),
  )
  clear?.addEventListener('click', () => {
    for (const i of inputs) i.checked = false
    focus()
    showClear()
    o.onChange?.()
  })
  if (clear) el.append(clear)
  el.append(list, error)
  showClear()

  return {
    el,
    values: () => inputs.filter((i) => i.checked).map((i) => i.value),
    select(values) {
      for (const i of inputs) i.checked = values.includes(i.value)
      showClear()
    },
    setError(text) {
      error.textContent = text ?? ''
      el.toggleAttribute('data-invalid', text !== null)
      for (const i of inputs) {
        if (text === null) i.removeAttribute('aria-invalid')
        else i.setAttribute('aria-invalid', 'true')
      }
    },
    focus,
    lock() {
      locked = true
      for (const i of inputs) i.disabled = true
      showClear()
    },
  }
}
