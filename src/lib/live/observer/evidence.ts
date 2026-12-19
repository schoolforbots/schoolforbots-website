import { schoolParts } from '../../school/time'
import { fresh, STALE_MS, type Facts } from '../facts'

const MAX_GAP_MS = 15_000

export function schoolDay(time: number) {
  const { year, month, day } = schoolParts(new Date(time))
  return year * 10000 + month * 100 + day
}

export interface Evidence {
  facts: Facts
  day: number
  generated: number
  classTime: number
  clubTime: number
}

function continuous(before: number | null, after: number | null) {
  return before !== null && after !== null && after >= before && after - before <= MAX_GAP_MS &&
    schoolDay(before) === schoolDay(after)
}

/** A wake without a new frame can withdraw evidence, never extend its lifetime. */
export function observe(previous: Evidence | undefined, input: Facts, now: number, resume = false) {
  const generated = previous?.generated ?? -Infinity
  const day = schoolDay(now)
  const tooNew = input.generatedAt !== null && input.generatedAt > now + STALE_MS
  const duplicate = input.generatedAt !== null && input.generatedAt <= generated
  const current = duplicate && previous ? previous.facts : input
  const classes = !tooNew && fresh(current.classAt, now, previous?.classTime)
  const clubs = !tooNew && fresh(current.clubAt, now, previous?.clubTime)
  const facts: Facts = {
    ...current,
    ...(!classes && { classAt: null, rooms: [] }),
    ...(!clubs && { clubAt: null, tables: [], places: null, plaza: null, clubOpen: null, squareOpen: null }),
    total: classes && clubs ? current.total : null,
  }
  const evidence: Evidence = {
    facts, day, generated: tooNew ? generated : Math.max(generated, current.generatedAt ?? -Infinity),
    classTime: facts.classAt ?? previous?.classTime ?? -Infinity,
    clubTime: facts.clubAt ?? previous?.clubTime ?? -Infinity,
  }
  const before = !resume && previous?.day === day ? previous.facts : undefined
  const classroom = before && continuous(before.classAt, facts.classAt) ? before : undefined
  const club = before && continuous(before.clubAt, facts.clubAt) ? before : undefined
  return { evidence, classroom, club }
}
