import { afterEach, describe, expect, it } from 'vitest'
import { closedUntil, reopensAt, setClosures } from '../../../src/lib/live/hours'
import { closedLine, squareClosedLine } from '../../../src/lib/live/live'

const at = (hm: string, date = '2026-12-15') => Date.parse(`${date}T${hm}:00+08:00`)

describe('when a closed place opens again', () => {
  afterEach(() => setClosures(null, null))

  it('the end of the closure on now; closures that touch read as one; none on, none', () => {
    const night: [number, number][] = [
      [at('00:00'), at('07:00')],
      [at('09:45'), at('10:31')],
    ]
    expect(closedUntil(night, at('01:00'))).toBe(at('07:00'))
    expect(closedUntil(night, at('08:00'))).toBeNull()
    expect(closedUntil([[at('23:30'), at('00:00', '2026-12-16')], [at('00:00', '2026-12-16'), at('07:00', '2026-12-16')]], at('23:40'))).toBe(at('07:00', '2026-12-16'))
    expect(closedUntil(null, at('01:00'))).toBeNull()
  })

  it('one that starts within a minute of now is on (the school a little ahead); further off it is still to come', () => {
    expect(closedUntil([[at('01:00') + 1000, at('07:00')]], at('01:00'))).toBe(at('07:00'))
    expect(closedUntil([[at('01:05'), at('07:00')]], at('01:00'))).toBeNull()
  })

  it('says the time for the club and the square from what the timeline read', () => {
    setClosures([[at('23:30'), at('07:00', '2026-12-16')]], null)
    expect(reopensAt('club', at('23:45'))).toBe('07:00')
    expect(reopensAt('square', at('23:45'))).toBeNull()
  })

  it('the lines: with the time, without it, and the square of an older school', () => {
    expect(closedLine('斗地主社', '07:00')).toBe('斗地主社关门了，07:00 开')
    expect(closedLine('斗地主社', null)).toBe('斗地主社关门了')
    expect(squareClosedLine('07:00')).toBe('广场关门了，07:00 开')
    expect(squareClosedLine(null)).toBe('广场没开')
  })
})
