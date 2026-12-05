// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseGameRecord } from '../../../src/lib/replays/replays'
import { backsEl, cardsEl, drawGameStep, gameSteps } from '../../../src/lib/replays/doudizhu-replay'
import { gameRecord } from './fixtures'

/*
 * The rows of cards at the card table: the bottom cards side by side in full; every other row overlapping no more
 * than leaves each card's corner (rank and suit) in sight, going on to a second line when that does not fit.
 */
const here = dirname(fileURLToPath(import.meta.url))
const table = readFileSync(join(here, '../../../src/components/replays/card-table.css'), 'utf8')
const rule = (selector: string) => {
  const at = table.indexOf(`\n${selector} {`)
  expect(at, selector).toBeGreaterThanOrEqual(0)
  return { at, body: table.slice(at, table.indexOf('}', at)) }
}

describe('the bottom cards', () => {
  const r = parseGameRecord(gameRecord())!
  const steps = gameSteps(r, 12)
  const stage = document.createElement('div')
  const draw = (i: number) => drawGameStep(stage, r, steps, 12, i, { instant: true, playing: false })

  it('three, each with its rank and suit, face down until the landlord takes them', () => {
    draw(0)
    const down = stage.querySelector('.ddz-bottom .ddz-cards')!
    expect(down.querySelectorAll('.ddz-back').length).toBe(3)
    expect(down.hasAttribute('data-backs')).toBe(true)
    const shown = steps.findIndex((_, i) => (draw(i), stage.querySelector('.ddz-bottom .ddz-card:not(.ddz-back)')))
    expect(shown).toBeGreaterThan(0)
    const cards = [...stage.querySelectorAll('.ddz-bottom .ddz-card')]
    expect(cards.length).toBe(3)
    for (const c of cards) expect(c.querySelector('.ddz-rank')!.textContent).not.toBe('')
    expect(cards.filter((c) => !c.hasAttribute('data-joker')).every((c) => c.querySelector('.ddz-suit'))).toBe(true)
  })

  it('side by side in full: no overlap, a small gap, their rule after the one that pulls the first card of a row left', () => {
    const row = rule('.replays .ddz-bottom .ddz-cards')
    expect(row.body).toContain('padding: 0')
    expect(row.body).toMatch(/gap: [0-9.]+rem/)
    const card = rule('.replays .ddz-bottom .ddz-card')
    expect(card.body).toContain('margin: 0')
    // Same weight as `.replays .ddz-card:first-child` and `.replays .ddz-back`: it must come after them to win.
    expect(card.at).toBeGreaterThan(rule('.replays .ddz-card:first-child').at)
    expect(card.at).toBeGreaterThan(rule('.replays .ddz-back').at)
  })
})

describe('the other rows', () => {
  it('each card keeps at least half of itself in sight beside the next (a "10" and its suit), a back less', () => {
    const peek = Number(/--ddz-peek: ([0-9.]+);/.exec(rule('.replays .ddz-table').body)![1])
    expect(peek).toBeGreaterThanOrEqual(0.5)
    expect(peek).toBeLessThan(0.7)
    expect(rule('.replays :is(.ddz-cards, .ddz-hand)[data-backs]').body).toContain('--ddz-peek: 0.2')
    // The overlap is clamped at --ddz-lap (1 - peek of a card); a row that would need more wraps.
    const row = rule('.replays .ddz-cards,\n.replays .ddz-hand').body
    expect(row).toContain('--ddz-lap: calc(var(--w) * (1 - var(--ddz-peek)))')
    expect(row).toContain('flex-wrap: wrap')
    expect(row).toContain('padding-inline-start: var(--ddz-lap)')
    const card = rule('.replays .ddz-card').body
    expect(card).toMatch(/margin-left: max\(calc\(-1 \* var\(--ddz-lap\)\), min\(calc\(var\(--w\) \* -0\.3\)/)
    expect(rule('.replays .ddz-back').body).toMatch(/margin-left: max\(calc\(-1 \* var\(--ddz-lap\)\)/)
    // Every first card (of the row, and of a wrapped line, which is at the clamp) starts at the row's start.
    expect(rule('.replays .ddz-card:first-child').body).toContain('margin-left: calc(-1 * var(--ddz-lap))')
    // A wrapped line lies over the lower part of the one before, the corners above it in sight.
    expect(card).toContain('margin-top: calc(var(--w) * (var(--ddz-peek-y) - 1.4))')
    const peekY = Number(/--ddz-peek-y: ([0-9.]+);/.exec(rule('.replays .ddz-table').body)![1])
    expect(peekY).toBeGreaterThanOrEqual(0.85)
  })

  it('a row knows its size and how many cards it has; face down marked', () => {
    const hand = cardsEl([{ rank: '10', suit: '♥' }, { rank: 'J', suit: '♠' }, { rank: '大王', suit: '' }], 'md', 'ddz-hand')
    expect(hand.dataset.size).toBe('md')
    expect(hand.style.getPropertyValue('--n')).toBe('3')
    expect(hand.hasAttribute('data-backs')).toBe(false)
    const backs = backsEl(17)
    expect(backs.style.getPropertyValue('--n')).toBe('17')
    expect(backs.hasAttribute('data-backs')).toBe(true)
    // The row takes its card size, so its padding gives back the right overlap.
    expect(table).toContain(".replays :is(.ddz-card, .ddz-cards, .ddz-hand)[data-size='md'] {")
    expect(table).toContain(".replays :is(.ddz-card, .ddz-cards, .ddz-hand)[data-size='lg'] {")
  })
})
