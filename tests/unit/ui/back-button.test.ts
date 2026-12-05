// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BACK_ICON, BACK_ICON_SIZE, BACK_LOOK, backButton } from '../../../src/lib/ui/back-button'

const ICONS_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../../node_modules/@lucide/astro/src/icons')

describe('back button', () => {
  it('a link to the list, a small quiet button, not a text link', () => {
    const a = backButton({ href: '/art/', label: '回到画廊', className: 'back' })
    expect(a.tagName).toBe('A')
    expect(a.getAttribute('href')).toBe('/art/')
    expect(a.className).toBe('ui-button back')
    expect(a.dataset.variant).toBe('quiet')
    expect(a.dataset.size).toBe('sm')
    expect(BACK_LOOK).toEqual({ variant: 'quiet', size: 'sm' })
  })

  it('the left arrow, then the words', () => {
    const a = backButton({ href: '/library/', label: '回到目录' })
    expect([...a.children].map((c) => c.tagName.toLowerCase())).toEqual(['svg', 'span'])
    const svg = a.querySelector('svg')!
    expect(svg.getAttribute('class')).toBe('lucide lucide-arrow-left')
    expect(svg.getAttribute('width')).toBe(String(BACK_ICON_SIZE))
    expect(svg.getAttribute('aria-hidden')).toBe('true')
    expect(svg.querySelectorAll('path')).toHaveLength(2)
    expect(a.querySelector('.ui-button__label')?.textContent).toBe('回到目录')
  })

  it('draws the same arrow as @lucide/astro', () => {
    const file = readFileSync(join(ICONS_DIR, 'arrow-left.ts'), 'utf8')
    const data = JSON.parse(file.match(/const iconData: LucideIconData = (\{.*\});/)![1]) as { node: [string, Record<string, string>][] }
    expect(BACK_ICON).toEqual(data.node)
  })
})
