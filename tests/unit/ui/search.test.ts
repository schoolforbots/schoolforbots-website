// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { enhanceSearch, highlight, hitRanges, matchesTerms, search, SEARCH_ICONS, searchTerms } from '../../../src/lib/ui/search'

const ICONS_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../../node_modules/@lucide/astro/src/icons')

const type = (input: HTMLInputElement, value: string) => {
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
}
const key = (el: Element, k: string) => {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })
  el.dispatchEvent(e)
  return e
}

afterEach(() => {
  document.body.replaceChildren()
  vi.useRealTimers()
})

describe('search: the HTML', () => {
  it('a search landmark named by its seen label, a search input tied to it, a clear button and a line for what was found', () => {
    const root = search({ label: '找一节课', placeholder: '课题、科目或学部', id: 'q1', className: 'find' })
    expect(root.className).toBe('ui-search find')
    expect(root.getAttribute('role')).toBe('search')
    const label = root.querySelector('label')!
    expect(label.textContent).toBe('找一节课')
    expect(label.classList.contains('sr-only')).toBe(false)
    expect(root.getAttribute('aria-labelledby')).toBe(label.id)
    const input = root.querySelector<HTMLInputElement>('.ui-search__field > input.ui-search__input')!
    expect(label.getAttribute('for')).toBe(input.id)
    expect(input.id).toBe('q1')
    expect(input.type).toBe('search')
    expect(input.getAttribute('placeholder')).toBe('课题、科目或学部')
    expect(input.getAttribute('autocomplete')).toBe('off')
    expect(input.maxLength).toBe(40)
    // The magnifier before the words, hidden from screen readers.
    const icon = root.querySelector('.ui-search__field > svg')!
    expect(icon.getAttribute('class')).toBe('lucide lucide-search')
    expect(icon.getAttribute('aria-hidden')).toBe('true')
    // The clear button is the shared one, named, hidden while there is nothing to clear.
    const clear = root.querySelector<HTMLButtonElement>('.ui-search__field > button.ui-search__clear')!
    expect(clear.classList.contains('ui-button')).toBe(true)
    expect(clear.dataset.variant).toBe('ghost')
    expect(clear.getAttribute('type')).toBe('button')
    expect(clear.getAttribute('aria-label')).toBe('清除')
    expect(clear.hidden).toBe(true)
    const result = root.querySelector<HTMLElement>('p.ui-search__result')!
    expect(result.getAttribute('aria-live')).toBe('polite')
    expect(result.hidden).toBe(true)
  })

  it('the label can be for screen readers only; words given at first show the clear button; ids are made up when not given', () => {
    const a = search({ label: '找学生', hideLabel: true, value: '小明' })
    const b = search({ label: '找学生' })
    expect(a.querySelector('label')!.classList.contains('sr-only')).toBe(true)
    expect(a.querySelector<HTMLInputElement>('input')!.value).toBe('小明')
    expect(a.querySelector<HTMLElement>('.ui-search__clear')!.hidden).toBe(false)
    expect(a.querySelector('input')!.id).not.toBe(b.querySelector('input')!.id)
    expect(a.querySelector('label')!.getAttribute('for')).toBe(a.querySelector('input')!.id)
  })

  it('draws the same Lucide icons as @lucide/astro', () => {
    for (const [name, nodes] of Object.entries(SEARCH_ICONS)) {
      const file = readFileSync(join(ICONS_DIR, `${name}.ts`), 'utf8')
      const data = JSON.parse(file.match(/const iconData: LucideIconData = (\{.*\});/)![1]) as { node: [string, Record<string, string>][] }
      expect(nodes, name).toEqual(data.node)
    }
  })
})

describe('search: matching', () => {
  it('the words looked for: split at spaces, lower case, each once', () => {
    expect(searchTerms('  光的  Light light ')).toEqual(['光的', 'light'])
    expect(searchTerms('   ')).toEqual([])
  })

  it('every word must be in one text or another', () => {
    expect(matchesTerms(['光的折射', '物理', '初中部'], ['折射', '初中'])).toBe(true)
    expect(matchesTerms(['光的折射', '物理', '初中部'], ['折射', '高中'])).toBe(false)
    expect(matchesTerms(['DNA 的结构'], ['dna'])).toBe(true)
  })

  it('marks every place a word is, overlapping ones joined, in any case', () => {
    expect(hitRanges('abcabc', ['bc'])).toEqual([
      [1, 3],
      [4, 6],
    ])
    expect(hitRanges('光的折射与反射', ['折射', '射与'])).toEqual([[2, 5]])
    const box = document.createElement('span')
    box.append(highlight('DNA 和 dna', ['dna']))
    expect(box.innerHTML).toBe('<mark class="ui-search__hit">DNA</mark> 和 <mark class="ui-search__hit">dna</mark>')
    box.replaceChildren(highlight('没有', ['x']))
    expect(box.innerHTML).toBe('没有')
  })
})

describe('search: the behaviour', () => {
  const setup = (o: { delayMs?: number; value?: string } = {}) => {
    const root = search({ label: '找一节课', value: o.value })
    document.body.append(root)
    const onSearch = vi.fn()
    const c = enhanceSearch(root, { onSearch, delayMs: o.delayMs })
    return { root, c, onSearch, input: root.querySelector<HTMLInputElement>('input')!, clear: root.querySelector<HTMLButtonElement>('.ui-search__clear')! }
  }

  it('waits for the typing to pause before searching, once for the last words', () => {
    vi.useFakeTimers()
    const { input, onSearch, clear } = setup()
    type(input, '光')
    expect(clear.hidden).toBe(false)
    vi.advanceTimersByTime(100)
    type(input, '光的')
    vi.advanceTimersByTime(249)
    expect(onSearch).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(onSearch.mock.calls).toEqual([['光的']])
  })

  it('Enter searches at once, and not again for the same words after the pause', () => {
    vi.useFakeTimers()
    const { input, onSearch } = setup()
    type(input, '折射')
    expect(key(input, 'Enter').defaultPrevented).toBe(true)
    expect(onSearch.mock.calls).toEqual([['折射']])
    vi.advanceTimersByTime(1000)
    expect(onSearch).toHaveBeenCalledTimes(1)
  })

  it('the clear button empties the box at once and puts the focus back in it', () => {
    vi.useFakeTimers()
    const { input, onSearch, clear } = setup({ value: '光' })
    expect(clear.hidden).toBe(false)
    clear.click()
    expect(input.value).toBe('')
    expect(clear.hidden).toBe(true)
    expect(document.activeElement).toBe(input)
    expect(onSearch.mock.calls).toEqual([['']])
  })

  it('Esc empties the box; with it empty, Esc is left to the page', () => {
    const { input, onSearch } = setup({ delayMs: 0 })
    type(input, '光')
    expect(key(input, 'Escape').defaultPrevented).toBe(true)
    expect(input.value).toBe('')
    expect(onSearch.mock.calls).toEqual([['光'], ['']])
    expect(key(input, 'Escape').defaultPrevented).toBe(false)
  })

  it('with no delay it searches on every keystroke', () => {
    const { input, onSearch } = setup({ delayMs: 0 })
    type(input, 'a')
    type(input, 'ab')
    expect(onSearch.mock.calls).toEqual([['a'], ['ab']])
  })

  it('set() from code, silently or not; say() fills the line under the box and hides it when empty', () => {
    const { root, c, input, onSearch, clear } = setup()
    c.set('课题', { silent: true })
    expect(input.value).toBe('课题')
    expect(clear.hidden).toBe(false)
    expect(onSearch).not.toHaveBeenCalled()
    c.set('科目')
    expect(onSearch.mock.calls).toEqual([['科目']])
    const line = root.querySelector<HTMLElement>('.ui-search__result')!
    c.say('找到 3 节课。')
    expect(line.textContent).toBe('找到 3 节课。')
    expect(line.hidden).toBe(false)
    c.say('')
    expect(line.hidden).toBe(true)
  })

  it('stops listening on destroy(), dropping a search still waiting', () => {
    vi.useFakeTimers()
    const { c, input, onSearch } = setup()
    type(input, '光')
    c.destroy()
    vi.advanceTimersByTime(1000)
    type(input, '光的')
    vi.advanceTimersByTime(1000)
    expect(onSearch).not.toHaveBeenCalled()
  })
})
