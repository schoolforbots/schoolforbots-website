/*
 * How far something has got (`ui-progress`): a few words, the percentage, and the browser's own bar in the school's
 * colour. Styles: components/ui/progress.css, imported by the page that uses it. `set(null)`: still going on, but
 * nobody can say how far (the bar moves by itself, and stands still under reduced motion).
 *
 * It is not a live region: every percent said aloud would be too much. The page says the turns (started, all sent) where
 * it says everything else.
 */
export interface ProgressController {
  el: HTMLElement
  set(share: number | null, words: string): void
}

export function progress(words: string, doc: Document = document): ProgressController {
  const el = doc.createElement('div')
  el.className = 'ui-progress'
  const line = doc.createElement('p')
  line.className = 'ui-progress__line'
  const label = doc.createElement('span')
  const percent = doc.createElement('span')
  percent.className = 'ui-progress__percent'
  line.append(label, percent)
  const bar = doc.createElement('progress')
  bar.className = 'ui-progress__bar'
  bar.max = 100
  el.append(line, bar)
  const set = (share: number | null, now: string) => {
    label.textContent = now
    bar.setAttribute('aria-label', now)
    if (share === null) {
      percent.textContent = ''
      bar.removeAttribute('value')
      return
    }
    const n = Math.round(Math.min(1, Math.max(0, share)) * 100)
    percent.textContent = `${n}%`
    bar.value = n
  }
  set(0, words)
  return { el, set }
}
