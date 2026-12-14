// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { rowLink, rowLinkAttrs, rowLinkMark, rowStatic, ROW_LINK_ICON_SIZE } from '../../../src/lib/ui/row-link'

const HERE = dirname(fileURLToPath(import.meta.url))

describe('row link', () => {
  it('its class, its address and its name for screen readers', () => {
    expect(rowLinkAttrs({ href: '/x/', label: '看回放：甲对乙，3比2' })).toEqual({ class: 'ui-row-link', href: '/x/', 'aria-label': '看回放：甲对乙，3比2' })
    expect(rowLinkAttrs({ href: '/x/', label: 'y', className: 'match-link' }).class).toBe('ui-row-link match-link')
  })

  it('the parts given, then the play mark at its end, hidden from screen readers', () => {
    const a = rowLink({ href: '/football/?match=1', label: '看回放：甲对乙', className: 'match-link' }, [Object.assign(document.createElement('span'), { className: 'side' }), '3:2'])
    expect(a.tagName).toBe('A')
    expect(a.getAttribute('href')).toBe('/football/?match=1')
    expect(a.className).toBe('ui-row-link match-link')
    expect(a.getAttribute('aria-label')).toBe('看回放：甲对乙')
    expect([...a.childNodes].map((n) => (n.nodeType === 3 ? n.textContent : (n as Element).className))).toEqual(['side', '3:2', 'ui-row-link__mark'])
    const mark = a.lastElementChild!
    expect(mark.getAttribute('aria-hidden')).toBe('true')
    expect(mark.textContent).toBe('')
  })

  it('draws the play icon as @lucide/astro does', () => {
    const svg = rowLinkMark().querySelector('svg')!
    expect(svg.getAttribute('class')).toBe('lucide lucide-play')
    expect(svg.getAttribute('width')).toBe(String(ROW_LINK_ICON_SIZE))
    const file = readFileSync(join(HERE, '../../../node_modules/@lucide/astro/src/icons/play.ts'), 'utf8')
    const data = JSON.parse(file.match(/const iconData: LucideIconData = (\{.*\});/)![1]) as { node: [string, Record<string, string>][] }
    expect([...svg.children].map((c) => [c.tagName.toLowerCase(), Object.fromEntries([...c.attributes].map((x) => [x.name, x.value]))])).toEqual(data.node)
  })

  it('a row that opens more under itself: a chevron, as @lucide/astro draws it, turned over while open', () => {
    const svg = rowLinkMark('expand').querySelector('svg')!
    expect(svg.getAttribute('class')).toBe('lucide lucide-chevron-down')
    const file = readFileSync(join(HERE, '../../../node_modules/@lucide/astro/src/icons/chevron-down.ts'), 'utf8')
    const data = JSON.parse(file.match(/const iconData: LucideIconData = (\{.*\});/)![1]) as { node: [string, Record<string, string>][] }
    expect([...svg.children].map((c) => [c.tagName.toLowerCase(), Object.fromEntries([...c.attributes].map((x) => [x.name, x.value]))])).toEqual(data.node)
    const css = readFileSync(join(HERE, '../../../src/components/ui/row-link.css'), 'utf8')
    expect(css).toMatch(/\.ui-row-link\[aria-expanded='true'\] \.ui-row-link__mark \.lucide-chevron-down \{\s*transform: rotate\(180deg\);/)
  })

  it('changes only colours between its states, so nothing moves; the hover inside (hover: hover); focus apart from hover', () => {
    const css = readFileSync(join(HERE, '../../../src/components/ui/row-link.css'), 'utf8')
    const rules = (sel: RegExp) => [...css.matchAll(new RegExp(`${sel.source}\\s*\\{([^}]*)\\}`, 'g'))].map((m) => m[1])
    for (const body of [...rules(/\.ui-row-link:hover/), ...rules(/\.ui-row-link:active/), ...rules(/\.ui-row-link:hover \.ui-row-link__mark/)]) {
      expect(body).not.toMatch(/(?:^|[\s;])(?:width|height|padding|margin|border-width|font-weight|transform)\s*:/)
    }
    expect(css).toMatch(/@media \(hover: hover\) \{\s*\.ui-row-link:hover/)
    expect(rules(/\.ui-row-link:focus-visible/)[0]).toMatch(/outline: 2px solid var\(--sfb-focus\)/)
    expect(rules(/\.ui-row-link:focus-visible/)[0]).not.toMatch(/background/)
    expect(rules(/\.ui-row-link/)[0]).toMatch(/cursor: pointer/)
  })

  it('a row among them that does not open: the same edge, ground and corners, no link, the mark\'s place kept as tall', () => {
    const row = rowStatic('ddz-row', ['匿名同学'])
    expect(row.tagName).toBe('DIV')
    expect(row.className).toBe('ui-row-static ddz-row')
    expect(row.textContent).toBe('匿名同学')
    const blank = row.lastElementChild as HTMLElement
    expect(blank.className).toBe('ui-row-link__blank')
    expect(blank.getAttribute('aria-hidden')).toBe('true')
    const css = readFileSync(join(HERE, '../../../src/components/ui/row-link.css'), 'utf8')
    const body = (sel: string) => css.match(new RegExp(`${sel.replace(/[.]/g, '\\.')}\\s*\\{([^}]*)\\}`))![1].trim()
    // Its block as the link's, without the pointer.
    for (const line of ['border: 1px solid var(--sfb-line);', 'border-radius: var(--sfb-radius-control);', 'background: var(--sfb-surface);']) {
      expect(body('.ui-row-link')).toContain(line)
      expect(body('.ui-row-static')).toContain(line)
    }
    expect(body('.ui-row-static')).not.toMatch(/cursor/)
    // The blank as big as the mark.
    expect(body('.ui-row-link__blank')).toMatch(/width: 1\.75rem;[\s\S]*height: 1\.75rem;/)
    expect(body('.ui-row-link__mark')).toMatch(/width: 1\.75rem;[\s\S]*height: 1\.75rem;/)
  })
})
