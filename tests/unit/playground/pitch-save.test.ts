// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AVATAR_R, BALL_R, BALL_SPOT, drawFrame, pauseFrame, playerLook, resumeFrame, setFrameSpeed } from '../../../src/lib/playground/pitch'
import type { AB, PenaltyKick, PlaygroundMatch, Side } from '../../../src/lib/playground/playground'
import { shootoutFrames, stepMs, type ShootoutFrame } from '../../../src/lib/playground/shootout'
import { bean, extra, fish, plain } from './fixtures'

/**
 * Every kind of kick, twice over (ten rounds, so the extra rounds too, and each side shooting and keeping): the three
 * saves, both down the middle and in, and each goal past a keeper diving the other way. A shoots first in odd rounds,
 * so the sides change between some kicks and not between others.
 */
const KINDS: [Side, Side, boolean][] = [
  ['L', 'L', false],
  ['R', 'R', false],
  ['M', 'M', false],
  ['M', 'M', true],
  ['L', 'R', true],
  ['L', 'M', true],
  ['R', 'L', true],
  ['R', 'M', true],
  ['M', 'L', true],
  ['M', 'R', true],
]
const everyKick: PlaygroundMatch = (() => {
  const kicks: PenaltyKick[] = []
  for (let r = 1; r <= 10; r++)
    for (const s of r % 2 ? (['a', 'b'] as const) : (['b', 'a'] as const)) {
      const [shot, dive, goal] = KINDS[kicks.length % KINDS.length]
      kicks.push({ round: r, shooter: s, shot, dive, goal, shotBy: null, diveBy: null })
    }
  const goals = (s: AB) => kicks.filter((k) => k.shooter === s && k.goal).length
  const [a, b] = [goals('a'), goals('b')]
  return { id: 201, date: '2026-12-03', round: 1, a: fish, b: bean, goalsA: a, goalsB: b, winner: a === b ? null : a > b ? 'a' : 'b', decidedBy: a === b ? 'draw' : 'kicks', kicks }
})()

interface Placed {
  x: number
  y: number
  scale: number
}
/** Where a figure or the ball is drawn: its centre in the picture's units, and its size (from its CSS transform). */
function placed(node: Element): Placed {
  const t = (node as SVGElement).style.transform
  const m = /translate\(([-\d.]+)px, ([-\d.]+)px\) rotate\([-\d.]+deg\) scale\(([-\d.]+)\)/.exec(t)
  if (!m) throw new Error(`not a placed transform: ${t}`)
  return { x: Number(m[1]), y: Number(m[2]), scale: Number(m[3]) }
}

/** The avatar of the side keeping in this kick: found by the look it wears, whichever figure that is. */
function keeperFigure(stage: HTMLElement, m: PlaygroundMatch, kick: PenaltyKick): Element {
  const keeping = m[kick.shooter === 'a' ? 'b' : 'a']
  const look = playerLook(keeping)
  const figs = [...stage.querySelectorAll('.pg-figure')].filter((f) => f.querySelector('image')!.getAttribute('href') === look.image)
  expect(figs).toHaveLength(1)
  return figs[0]
}

/** The ball and this kick's keeper at the end of the kick: how far apart their centres are, and their radii. */
function ballAndKeeper(stage: HTMLElement, m: PlaygroundMatch, kick: PenaltyKick) {
  const k = placed(keeperFigure(stage, m, kick))
  const b = placed(stage.querySelector('.pg-ball')!)
  return { k, b, d: Math.hypot(k.x - b.x, k.y - b.y), kr: AVATAR_R * k.scale, br: BALL_R * b.scale }
}

/** Where the two players and the ball are drawn. */
const places = (stage: HTMLElement) => ['.pg-shooter', '.pg-keeper', '.pg-ball'].map((s) => stage.querySelector<SVGElement>(s)!.style.transform)

const kickSteps = (frames: ShootoutFrame[]) => frames.map((f, i) => [f, i] as const).filter(([f]) => f.kick)

describe('a save: the ball in the keeper’s hands', () => {
  it('the two sides wear different avatars here, so the keeper is told by his own', () => {
    expect(playerLook(fish).image).not.toBe(playerLook(bean).image)
  })

  it('on every save, drawn at once, the ball’s centre is well inside this kick’s keeper’s avatar', () => {
    const frames = shootoutFrames(everyKick)
    const saves = kickSteps(frames).filter(([f]) => !f.kick!.goal)
    // Left, right and middle, each side keeping, before and after the sides change, in the extra rounds.
    expect(new Set(saves.map(([f]) => f.kick!.dive))).toEqual(new Set(['L', 'R', 'M']))
    expect(new Set(saves.map(([f]) => f.swap))).toEqual(new Set([true, false]))
    expect(saves.some(([f]) => f.extra)).toBe(true)
    for (const [f, i] of saves) {
      const stage = document.createElement('div')
      drawFrame(stage, everyKick, f, { instant: true })
      const { k, b, d, kr } = ballAndKeeper(stage, everyKick, f.kick!)
      // In his hands: no further from his centre than half his avatar's radius.
      expect(d, `step ${i}`).toBeLessThanOrEqual(kr / 2)
      // On the side dived to.
      if (f.kick!.dive === 'L') expect(k.x, `step ${i}`).toBeLessThan(160)
      if (f.kick!.dive === 'R') expect(k.x, `step ${i}`).toBeGreaterThan(160)
      if (f.kick!.dive === 'M') expect(b.x, `step ${i}`).toBe(160)
    }
  })

  it('on every goal the ball is in the net, the keeper on the side he dived to and clear of the ball', () => {
    const frames = shootoutFrames(everyKick)
    for (const [f, i] of kickSteps(frames).filter(([f]) => f.kick!.goal)) {
      const stage = document.createElement('div')
      drawFrame(stage, everyKick, f, { instant: true })
      const { k, b, d, kr, br } = ballAndKeeper(stage, everyKick, f.kick!)
      // Inside the goal's frame (96–224 across, 46–106 down).
      expect(b.x - br, `step ${i}`).toBeGreaterThan(96)
      expect(b.x + br, `step ${i}`).toBeLessThan(224)
      expect(b.y - br, `step ${i}`).toBeGreaterThan(46)
      expect(b.y + br, `step ${i}`).toBeLessThan(106)
      expect(d, `step ${i}`).toBeGreaterThan(kr + br + 4)
      const side = f.kick!.dive
      if (side === 'L') expect(k.x).toBeLessThan(160)
      if (side === 'R') expect(k.x).toBeGreaterThan(160)
      if (side === 'M') expect(k.x).toBe(160)
    }
  })

  it('the end of the match shows the last kick as its own step ended', () => {
    for (const m of [everyKick, plain, extra]) {
      const frames = shootoutFrames(m)
      const stage = document.createElement('div')
      drawFrame(stage, m, frames.at(-2)!, { instant: true })
      const last = places(stage)
      drawFrame(stage, m, frames.at(-1)!, { instant: true })
      expect(places(stage)).toEqual(last)
    }
  })

  describe('played, not drawn at once', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    })
    afterEach(() => {
      vi.useRealTimers()
    })

    /** Each kick of `m` drawn at once, and played from the step before to its end by `play`: the same places. */
    const sameEnd = (m: PlaygroundMatch, play: (stage: HTMLElement, f: ShootoutFrame) => void) => {
      const frames = shootoutFrames(m)
      for (const [f, i] of kickSteps(frames)) {
        const at = document.createElement('div')
        drawFrame(at, m, f, { instant: true })
        const stage = document.createElement('div')
        drawFrame(stage, m, frames[i - 1], { instant: true })
        play(stage, f)
        expect(stage.querySelector('.pg-scene')!.getAttribute('data-phase'), `step ${i}`).toBe('result')
        expect(places(stage), `step ${i}`).toEqual(places(at))
        if (!f.kick!.goal) {
          const { d, kr } = ballAndKeeper(stage, m, f.kick!)
          expect(d, `step ${i}`).toBeLessThanOrEqual(kr / 2)
        }
      }
    }

    it('at 1×, 0.5× and 2×, each kick ends where it is drawn at once', () => {
      for (const speed of [1, 0.5, 2])
        sameEnd(everyKick, (stage, f) => {
          drawFrame(stage, everyKick, f, { instant: false, speed })
          vi.advanceTimersByTime(stepMs('kick', f.firstExtra) / speed)
        })
    })

    it('paused in the flight and played again, or sped up on the way, each kick ends the same', () => {
      sameEnd(everyKick, (stage, f) => {
        drawFrame(stage, everyKick, f, { instant: false, speed: 1 })
        const shot = f.phases.find((p) => p.phase === 'shot')!.at
        vi.advanceTimersByTime(shot + 100)
        pauseFrame(stage)
        vi.advanceTimersByTime(5000)
        resumeFrame(stage)
        setFrameSpeed(stage, 2)
        vi.advanceTimersByTime(stepMs('kick', f.firstExtra))
      })
    })

    it('starts the ball from the spot as the players walk to their places', () => {
      const frames = shootoutFrames(everyKick)
      const stage = document.createElement('div')
      drawFrame(stage, everyKick, frames[1], { instant: true })
      expect(stage.querySelector<SVGElement>('.pg-ball')!.style.transform).not.toBe(BALL_SPOT)
      drawFrame(stage, everyKick, frames[2], { instant: false, speed: 1 })
      expect(stage.querySelector<SVGElement>('.pg-ball')!.style.transform).toBe(BALL_SPOT)
      // And before the first kick, it is on the spot.
      const first = document.createElement('div')
      drawFrame(first, everyKick, frames[0], { instant: true })
      expect(first.querySelector<SVGElement>('.pg-ball')!.style.transform).toBe(BALL_SPOT)
    })
  })
})
