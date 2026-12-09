// @vitest-environment happy-dom
// Replays at their hardest: a full class, a last row not full, long names (with no spaces too), long lines, a question
// many asked, old anonymous classmates; and the picture keeping its size from step to step.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseClassReplay, parseGameRecord } from '../../../src/lib/replays/replays'
import { classSide, classSteps, CROWD, drawClassStep, LIT_ASKERS, sceneOf } from '../../../src/lib/replays/class-replay'
import { drawGameStep, gameSteps } from '../../../src/lib/replays/doudizhu-replay'
import { classView, gameView } from '../../../src/lib/replays/replays-mount'
import { lookOf } from '../../../src/lib/replays/people'
import { DOUDOU, OLD1, OLD2, gameRecord, session } from './fixtures'

const text = (n: Element) => seen(n).textContent?.replace(/\s+/g, ' ').trim()
const here = dirname(fileURLToPath(import.meta.url))
const css = (name: string) => readFileSync(join(here, '../../../src/components/replays', name), 'utf8')
/** The declarations of a rule, by its exact selector. */
const rule = (sheet: string, selector: string) => {
  const at = sheet.indexOf(`${selector} {`)
  expect(at, selector).toBeGreaterThanOrEqual(0)
  return sheet.slice(at, sheet.indexOf('}', at))
}

// The most a class has (the school's classSize.max in its example config).
const FULL = 120
const LONG_CN = '欧阳诸葛司马上官家的超级无敌宇宙第一聪明可爱又特别爱提问的小机器人'
const LONG_LATIN = 'Supercalifragilisticexpialidocious_RobotNumber_0000000099家的NoSpacesAtAllInThisVeryLongName'
const LONG_LINE = `${'秋天白天变短、气温降低，叶绿素慢慢分解，黄色就显露出来了；'.repeat(6)}https://example.org/a/very/long/link/with/no/spaces/at/all/and/on/and/on`
const at = (sec: number) => ({ at: new Date(Date.parse(session.startedAt) + sec * 1000).toISOString(), offsetMs: sec * 1000 })
const look = { aiType: 'kimi', avatar: { background: 'yellow', border: null } }

function stressClass(size: number) {
  const others = Array.from({ length: size - 1 }, (_, i) => ({ studentId: 100 + i, anonId: null, displayName: i === 3 ? LONG_CN : i === 5 ? LONG_LATIN : `家长${i}家的同学${i}` }))
  const askers = [others[3], DOUDOU, ...others.slice(5, 18)].map((p) => ({ ...p, question: `${p.displayName}想问：常绿树为什么不变黄？` }))
  const events = [
    { kind: 'roster', joined: [{ ...DOUDOU, ...look }, ...others.map((p) => ({ ...p, ...look }))], left: [] },
    { kind: 'teacher', text: LONG_LINE },
    { kind: 'called_on', ...others[5], questionKind: 'review', question: LONG_LINE },
    { kind: 'answer', ...others[3], text: LONG_LINE },
    { kind: 'qa', segment: 1, ...askers[0], question: askers[0].question, answer: LONG_LINE, askers },
    { kind: 'dismissal' },
  ]
  return parseClassReplay({ ...session, events: events.map((event, i) => ({ seq: i + 1, ...at(i * 60), event })) })!
}

// What the eye reads: a student name's sentence for screen readers left out.
function seen<T extends Node>(n: T): T {
  const c = n.cloneNode(true) as Element
  c.querySelectorAll?.('.ui-student-name .sr-only, .ui-student-name .ui-tooltip').forEach((x) => x.remove())
  return c as unknown as T
}

describe('a full class', () => {
  const r = stressClass(FULL)
  const steps = classSteps(r)
  const stage = document.createElement('div')
  const draw = (i: number) => drawClassStep(stage, r, steps, 12, i, { instant: true, playing: false })

  it('has a seat for everyone, smaller from CROWD seats on, the own student first', () => {
    draw(0)
    const seats = stage.querySelector('.cr-seats')!
    expect(seats.querySelectorAll('.cr-seat').length).toBe(FULL)
    expect(seats.hasAttribute('data-crowd')).toBe(true)
    expect(seats.querySelector('.cr-seat')!.hasAttribute('data-own')).toBe(true)
    // A small class keeps the big seats.
    const small = document.createElement('div')
    const few = stressClass(CROWD - 1)
    drawClassStep(small, few, classSteps(few), 12, 0, { instant: true, playing: false })
    expect(small.querySelector('.cr-seats')!.hasAttribute('data-crowd')).toBe(false)
  })

  it('long names are whole in the page (cut short only by the styles), in the tooltip too, the number still there', () => {
    draw(0)
    for (const name of [LONG_CN, LONG_LATIN]) {
      const seat = [...stage.querySelectorAll('.cr-seat')].find((s) => s.querySelector('.rp-name-text .ui-student-name__name')?.textContent === name)!
      const words = seat.querySelector<HTMLElement>('.rp-name-text')!
      expect(words.title.startsWith(`${name} #`)).toBe(true)
      expect(seat.querySelector('.rp-name-text .ui-student-name__number')).not.toBeNull()
      // On the stage the name is cut, and the full name is in its tooltip.
      expect(words.dataset.cut).toBe('tip')
      expect(words.querySelector('.ui-tooltip')?.textContent).toBe(words.title)
    }
    // A cut student name cuts a long name on its line, the number kept.
    const names = css('../ui/student-name.css')
    expect(rule(names, "  .ui-student-name[data-cut] .ui-student-name__name")).toMatch(/white-space: nowrap[\s\S]*text-overflow: ellipsis/)
  })

  it('long lines are whole in the bubble for screen readers, cut to three lines for the eye; whole in the record', () => {
    draw(1)
    expect(stage.querySelector('.cr-talk .cr-bubble-text')!.textContent).toBe(LONG_LINE)
    draw(3)
    expect(stage.querySelector('.cr-seat .cr-bubble-text')!.textContent).toBe(LONG_LINE)
    const room = css('class-room.css')
    expect(rule(room, '.replays .cr-talk > .cr-bubble .cr-bubble-text')).toContain('-webkit-line-clamp: 3')
    expect(rule(room, '.replays .cr-seat > .cr-bubble .cr-bubble-text')).toContain('-webkit-line-clamp: 3')
    const side = classSide(r, steps, 12, () => {})
    expect([...side.node.querySelectorAll('.cr-item[data-kind="answer"] .cr-text')].map((p) => p.textContent)).toEqual([LONG_LINE])
  })

  it('a question many asked: the first few others marked, the rest as +N, all of them folded in the record', () => {
    const qa = steps.findIndex((s) => s.moment.event.kind === 'qa')
    const scene = sceneOf(steps[qa])
    // 15 questions from 15 students: the first asks, LIT_ASKERS more marked, the other 11 counted.
    expect(scene.targets.length).toBe(LIT_ASKERS)
    expect(scene.moreAskers).toBe(15 - 1 - LIT_ASKERS)
    draw(qa)
    expect(stage.querySelectorAll('.cr-seat[data-target]').length).toBe(LIT_ASKERS)
    expect(stage.querySelectorAll('.cr-bubble').length).toBe(2)
    const more = stage.querySelector<HTMLElement>('.cr-seat .cr-more-askers')!
    expect(text(more)).toBe('+11')
    expect(more.title).toBe('另外还有 11 位同学问了')
    const side = classSide(r, steps, 12, () => {})
    const fold = side.node.querySelector<HTMLDetailsElement>('.cr-item[data-kind="qa"] details.cr-askers')!
    expect(fold.open).toBe(false)
    expect(text(fold.querySelector('summary')!)).toBe('还有 14 个同类的问题')
    expect(fold.querySelectorAll('.cr-asker-item').length).toBe(14)
    expect(text(fold.querySelector('.cr-asker-item')!)).toContain('莉莉家的豆豆#0012自家孩子 问：')
  })

  it('the classroom is a fixed height, its front row too, and the seats a grid (the last row in line)', () => {
    const room = css('class-room.css')
    expect(rule(room, '.replays .cr-room')).toMatch(/\n  height: min\(/)
    expect(rule(room, '.replays .cr-stagerow')).toMatch(/\n  height: \d/)
    const seats = rule(room, '.replays .cr-seats')
    expect(seats).toContain('display: grid')
    expect(seats).toContain('grid-template-columns: repeat(auto-fit, var(--cr-seat))')
    // The page does not measure the classroom: its height is its own.
    const { node } = classView(r, 12)
    expect(node.querySelector('.ui-replay__stage .cr-room')).not.toBeNull()
  })

  it('every step leaves the same picture behind: the seats, the front and the room are the same nodes', () => {
    draw(0)
    const roomNode = stage.querySelector('.cr-room')
    const seatNodes = [...stage.querySelectorAll('.cr-seat')]
    for (let i = 0; i < steps.length; i++) {
      draw(i)
      expect(stage.querySelector('.cr-room')).toBe(roomNode)
      expect([...stage.querySelectorAll('.cr-seat')]).toEqual(seatNodes)
      expect(stage.querySelectorAll('.cr-stagerow').length).toBe(1)
    }
  })
})

describe('old anonymous classmates', () => {
  it('show their name and the anonymous look, with no number and no empty badge', () => {
    const r = parseClassReplay({
      ...session,
      events: [
        { seq: 1, ...at(0), event: { kind: 'roster', joined: [{ ...DOUDOU, ...look }, { ...OLD1, aiType: null, avatar: null }, { ...OLD2, aiType: null, avatar: null }], left: [] } },
        { seq: 2, ...at(60), event: { kind: 'answer', ...OLD1, text: '我觉得是叶绿素。' } },
      ],
    })!
    const steps = classSteps(r)
    const stage = document.createElement('div')
    drawClassStep(stage, r, steps, 12, 1, { instant: true, playing: false })
    const seats = [...stage.querySelectorAll('.cr-seat')].slice(1)
    expect(seats.length).toBe(2)
    for (const seat of seats) {
      expect(text(seat.querySelector('.cr-seat-name')!)).toBe('匿名同学')
      expect(seat.querySelector('.ui-student-name__number, .ui-badge')).toBeNull()
      const anon = lookOf({ studentId: null })
      expect(seat.querySelector('.rp-avatar img')!.getAttribute('src')).toBe(anon.image)
      expect(seat.querySelector<HTMLElement>('.rp-avatar')!.style.getPropertyValue('--avatar-bg')).toBe(anon.background)
    }
    const side = classSide(r, steps, 12, () => {})
    const said = side.node.querySelector('.cr-item[data-kind="answer"] .rp-name')!
    expect(text(said)).toBe('匿名同学')
    expect(said.querySelector('.ui-badge')).toBeNull()
  })
})

describe('a card table with long names', () => {
  const raw = gameRecord()
  raw.seats[1] = { ...raw.seats[1], displayName: LONG_LATIN }
  raw.seats[2] = { studentId: 88, anonId: null, displayName: LONG_CN, bot: false, aiType: 'kimi', avatar: { background: 'yellow', border: 'white' } } as (typeof raw.seats)[number]
  const r = parseGameRecord(raw)!
  const steps = gameSteps(r, 12)
  const stage = document.createElement('div')
  const draw = (i: number) => drawGameStep(stage, r, steps, 12, i, { instant: true, playing: false })

  it('the names whole in the page and the tooltip, the number kept; the end lists them the same way', () => {
    draw(0)
    for (const name of [LONG_CN, LONG_LATIN]) {
      const plate = [...stage.querySelectorAll('.ddz-plate')].find((p) => p.querySelector('.rp-name-text .ui-student-name__name')?.textContent === name)!
      expect(plate.querySelector<HTMLElement>('.rp-name-text')!.title.startsWith(`${name} #`)).toBe(true)
      expect(plate.querySelector('.rp-name-text .ui-student-name__number')).not.toBeNull()
    }
    draw(steps.length - 1)
    const score = [...stage.querySelectorAll('.ddz-score-name .rp-name-text .ui-student-name__name')].map((n) => n.textContent)
    expect(score).toEqual(['莉莉家的豆豆', LONG_LATIN, LONG_CN])
  })

  it('keeps every seat the same shape at every step: the marks line there before any mark, a row of cards even when none are left', () => {
    for (let i = 0; i < steps.length; i++) {
      draw(i)
      for (const seat of stage.querySelectorAll('.ddz-seat')) {
        expect(seat.querySelectorAll('.ddz-plate > .ddz-marks').length, `step ${i}`).toBe(1)
        expect(seat.querySelectorAll(':scope > .ddz-hand').length, `step ${i}`).toBe(1)
      }
      // A row of cards says how many it has, for how much they overlap on one line.
      for (const row of stage.querySelectorAll<HTMLElement>('.ddz-hand, .ddz-cards')) {
        if (row.childElementCount) expect(row.style.getPropertyValue('--n')).toBe(String(row.childElementCount))
      }
    }
    const table = css('card-table.css')
    expect(rule(table, '.replays .ddz-table')).toContain('grid-template-rows: auto minmax(0, 1fr) auto')
    expect(rule(table, '.replays .ddz-cards,\n.replays .ddz-hand')).toContain('flex-wrap: wrap')
    expect(rule(table, '.replays .game-replay .ui-replay__stage')).toContain('display: grid')
  })

  it('in the page: the player measures the table (its stage kept as tall as the tallest step)', () => {
    const { node, player } = gameView(r, 12)
    expect(node.querySelector('.ui-replay__probe')).not.toBeNull()
    player.destroy()
  })
})
