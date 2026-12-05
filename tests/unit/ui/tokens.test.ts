import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const css = readFileSync(fileURLToPath(new URL('../../../src/styles/ui.css', import.meta.url)), 'utf8')

// The declarations in the block that opens with `selector {`.
function block(selector: string): Record<string, string> {
  const start = css.indexOf(selector)
  if (start === -1) throw new Error(`ui.css has no block for ${selector}`)
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start))
  return Object.fromEntries([...body.matchAll(/(--sfb-[a-z-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))
}

describe('component tokens', () => {
  const light = block(':root {')
  const dark = block(":root[data-theme='dark']")
  const auto = block(":root:not([data-theme='light'])")

  it('the two night blocks are the same', () => {
    expect(Object.keys(dark).length).toBeGreaterThan(3)
    expect(auto).toEqual(dark)
  })

  it('every colour set again at night is one the day sets', () => {
    for (const name of Object.keys(dark)) expect(light, name).toHaveProperty(name)
  })

  it('colours are made from the theme colours, not written out', () => {
    for (const [name, value] of Object.entries({ ...light, ...dark })) {
      if (name.includes('shadow')) continue
      expect(value, name).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i)
    }
  })
})

describe('the always-day scope', () => {
  const tokens = readFileSync(fileURLToPath(new URL('../../../src/styles/tokens.css', import.meta.url)), 'utf8')
  const declarations = (selector: string) => {
    const start = tokens.indexOf(selector)
    if (start === -1) throw new Error(`tokens.css has no block for ${selector}`)
    const body = tokens.slice(tokens.indexOf('{', start) + 1, tokens.indexOf('}', start))
    return Object.fromEntries([...body.matchAll(/(--sfb-[a-z-]+)\s*:\s*([^;]+);/g)].filter((m) => !m[1].startsWith('--sfb-font')).map((m) => [m[1], m[2].trim()]))
  }

  it('.sfb-day has the same colours as the day', () => {
    expect(declarations('.sfb-day {')).toEqual(declarations(':root {'))
  })
})
