// The questionnaire's answers put aside in this tab when the sign-in has run out, for the same parent to find after
// signing in again (questionnaire-mount.ts). Nothing else is kept, and signing out drops it (account.ts).
import { safeSessionStorage } from '../status/mount'
import { parseSaved, type Answers } from './questionnaire'

const KEY = 'sfb-questionnaire'

/** The answers last handed in and the key they went with, so that the same answers again are the same submission. */
export interface Sent {
  key: string
  answers: Answers
}

export interface Draft {
  /** Whose answers these are (the school's opaque name for the parent). */
  account: string
  /** The version of the questions they answer. */
  version: number
  answers: Answers
  sent: Sent | null
}

/** Puts the answers aside; false when the browser keeps nothing for the site. */
export function saveDraft(draft: Draft, storage = safeSessionStorage()): boolean {
  try {
    if (!storage) return false
    storage.setItem(KEY, JSON.stringify(draft))
    return true
  } catch {
    return false
  }
}

export function hasDraft(storage = safeSessionStorage()): boolean {
  try {
    return storage?.getItem(KEY) != null
  } catch {
    return false
  }
}

export function dropDraft(storage = safeSessionStorage()): void {
  try {
    storage?.removeItem(KEY)
  } catch {
    // Nothing is kept where storage is blocked.
  }
}

/** Takes the answers put aside: once, and only for this parent and these questions. Another's are dropped unseen. */
export function takeDraft(account: string, version: number, storage = safeSessionStorage()): Draft | null {
  let raw: string | null = null
  try {
    raw = storage?.getItem(KEY) ?? null
  } catch {
    return null
  }
  if (raw === null) return null
  dropDraft(storage)
  try {
    const d = JSON.parse(raw) as Record<string, unknown> | null
    if (!d || d.account !== account || d.version !== version) return null
    const answers = parseSaved(d.answers)
    if (!answers) return null
    const sent = d.sent as Record<string, unknown> | null
    const before = sent && typeof sent.key === 'string' ? parseSaved(sent.answers) : null
    return { account, version, answers, sent: before ? { key: sent!.key as string, answers: before } : null }
  } catch {
    return null
  }
}
