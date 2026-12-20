import { readLatestReveal, readPicture, type ArtPicture, type ArtReveal, type ArtSources } from '../art/art'
import { fresh } from './facts'
import { schoolDateOf } from './timeline'
import type { ArtStory } from '../ui/art-story'

function normalized(s: string) {
  return s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}\p{Cf}]/gu, '')
}

function clue(word: string, hint: ArtPicture['hint']) {
  if (hint.length !== [...word].length || hint.length > 12) return ''
  const count = `${hint.length} 个字`
  const category = hint.category.trim()
  if (!category || [...category].length > 20 || normalized(category).includes(normalized(word))) return count
  return `${count}，${category}`
}

// A date without an explicit zone would be interpreted in the visitor's time zone.
function instant(s: string | null) {
  if (!s || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(s)) return NaN
  // Date.parse silently normalizes e.g. February 30 into March.
  const date = s.slice(0, 10)
  const day = Date.parse(date)
  return Number.isFinite(day) && new Date(day).toISOString().startsWith(date) ? Date.parse(s) : NaN
}

export function isToday(reveal: ArtReveal, now: number, snapshot: number | null) {
  const at = instant(reveal.revealedAt)
  return at <= now && schoolDateOf(at) === reveal.date && schoolDateOf(now) === reveal.date
    && !dayConflict(now, snapshot)
}

export function dayConflict(now: number, snapshot: number | null) {
  return fresh(snapshot, now) && schoolDateOf(snapshot) !== schoolDateOf(now)
}

export type StoryResult = 'closed' | { omit?: number; story?: ArtStory }

/** A concurrent gallery read might still contain the picture that just disappeared. */
export async function readStory(src: ArtSources, now: () => number, snapshot: () => number | null): Promise<StoryResult> {
  const reveal = await readLatestReveal(src)
  if (reveal === 'closed') return 'closed'
  if (!reveal || src.signal?.aborted || !isToday(reveal, now(), snapshot())) return {}
  const omit = reveal.pictureId
  const picture = await readPicture(src, omit)
  if (picture === 'closed') return 'closed'
  if (typeof picture !== 'object' || !picture.revealed || !picture.word?.trim()
    || instant(picture.revealedAt) !== instant(reveal.revealedAt) || !isToday(reveal, now(), snapshot())) return { omit }
  return { omit, story: { id: omit, at: instant(reveal.revealedAt), rows: picture.rows, clue: clue(picture.word, picture.hint) } }
}
