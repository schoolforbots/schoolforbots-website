/*
 * A student's full name with their number right after it (`ui-student-name`): 阿杰家的小鱼 #0037. Every
 * place on the site that names a student by their full name uses it. Styles: components/ui/student-name.css. The same
 * HTML comes from components/ui/StudentName.astro and from `studentName()` below:
 *
 *   <span class="ui-student-name" title="阿杰家的小鱼 #0037">
 *     <span class="ui-student-name__name" aria-hidden="true">阿杰家的小鱼</span>
 *     <span class="ui-student-name__number ui-badge" data-tone="quiet" data-size="sm" aria-hidden="true">#0037</span>
 *     <span class="sr-only">阿杰家的小鱼，学号 0037</span>
 *   </span>
 *
 * - The number is `#` and the number, zero-padded to at least 4 digits (`formatStudentNumber()`, the only place the
 *   site writes one), in a faint small badge.
 * - A name the school sent with its number already on it (the clubs' `"阿杰家的小鱼 #0037"`) has it taken off first,
 *   so it is not said twice; with no `studentId`, the number on the name is the one shown.
 * - 匿名同学, one who has left the school and the sparring partner (`anonymous`) have their name only.
 * - A long name runs on to the next line like words in a sentence, and the number follows its last word, never split
 *   from it: the whole name is always there to read, on a phone too. Screen readers hear "阿杰家的小鱼，学号 0037".
 * - `cut: 'tip'`, only for a place of fixed size where a second line would push things out of place (a name plate on
 *   a replay's stage): the name is cut with an ellipsis, the number still whole, and the full name shows in a tooltip
 *   when the name is tapped, pointed at or reached with Tab (it becomes a stop of the Tab key).
 * - `cut: 'plain'`, for a name inside something that is itself pressed (an option of a switch): cut the same, with no
 *   tooltip of its own; the place has to show the full name somewhere else.
 */

import { TOOLTIP_HOST, tooltip } from './tooltip'

/** A student number as the site shows it: `#0037`; `#12345` for five digits. */
export function formatStudentNumber(id: number): string {
  return `#${String(id).padStart(4, '0')}`
}

// A number at the end of a name, as the school adds it: " #0037" (a full-width ＃ too).
const NUMBER_ON_NAME = /\s*[#＃]\s*(\d+)\s*$/

/** A name without the number the school may have put on its end, and that number (null when there is none). */
export function splitStudentName(name: string): { name: string; studentId: number | null } {
  const m = NUMBER_ON_NAME.exec(name)
  if (!m || m.index === 0) return { name: name.trim(), studentId: null }
  return { name: name.slice(0, m.index).trim(), studentId: Number(m[1]) }
}

export interface StudentNameInput {
  /** The name to show: a full name (阿杰家的小鱼), with or without the school's " #0037" on it. */
  name: string
  /** The student's number; null or left out for one who has none to show. */
  studentId?: number | null
  /** 匿名同学, one who has left, the sparring partner: the name alone, no number. */
  anonymous?: boolean
  /**
   * Cut a long name with an ellipsis instead of letting it run on to the next line: with the full name in a tooltip
   * (`tip`), or with none, inside something that is itself pressed (`plain`). Only where a second line cannot fit.
   */
  cut?: 'tip' | 'plain'
  /** More classes, for its place in the page. */
  className?: string
}

export interface StudentNameParts {
  name: string
  /** `#0037`, or null when no number is shown. */
  number: string | null
  /** As read: "阿杰家的小鱼 #0037". */
  text: string
  /** As heard: "阿杰家的小鱼，学号 0037". */
  label: string
}

/** What a student's name shows: the name, the number after it, and the whole as read and as heard. */
export function studentNameParts(p: StudentNameInput): StudentNameParts {
  const split = splitStudentName(p.name)
  const id = p.anonymous ? null : (p.studentId ?? split.studentId)
  const number = id === null || !Number.isSafeInteger(id) || id < 1 ? null : formatStudentNumber(id)
  return {
    name: split.name,
    number,
    text: number ? `${split.name} ${number}` : split.name,
    label: number ? `${split.name}，学号 ${number.slice(1)}` : split.name,
  }
}

/** The name as plain words, for a label, a title or a sentence: "阿杰家的小鱼 #0037". */
export const studentNameText = (p: StudentNameInput): string => studentNameParts(p).text

/** The name as a screen reader should say it: "阿杰家的小鱼，学号 0037". */
export const studentNameLabel = (p: StudentNameInput): string => studentNameParts(p).label

const ROOT = 'ui-student-name'

/** The outer span's class and title; StudentName.astro spreads the same. */
export function studentNameAttrs(p: StudentNameInput): Record<string, string> {
  const a: Record<string, string> = { class: [ROOT, p.className ?? ''].filter(Boolean).join(' '), title: studentNameParts(p).text }
  if (p.cut) a['data-cut'] = p.cut
  // A cut name with its tooltip: a stop of the Tab key, so the full name can be reached without a pointer too.
  if (p.cut === 'tip') {
    a.class += ` ${TOOLTIP_HOST}`
    a.tabindex = '0'
  }
  return a
}

/** The number's class and badge attributes (a quiet small badge). */
export const STUDENT_NUMBER_ATTRS: Readonly<Record<string, string>> = {
  class: `${ROOT}__number ui-badge`,
  'data-tone': 'quiet',
  'data-size': 'sm',
  'aria-hidden': 'true',
}

let tips = 0
/** An id for a cut name's tooltip, new on each call. */
export const studentNameTipId = (): string => `ui-student-name-tip-${++tips}`

/** A student's name and number. */
export function studentName(p: StudentNameInput, doc: Document = document): HTMLSpanElement {
  const parts = studentNameParts(p)
  const span = (attrs: Record<string, string>, text: string) => {
    const el = doc.createElement('span')
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    el.textContent = text
    return el
  }
  const root = span(studentNameAttrs(p), '')
  root.append(span({ class: `${ROOT}__name`, 'aria-hidden': 'true' }, parts.name))
  if (parts.number) root.append(span({ ...STUDENT_NUMBER_ATTRS }, parts.number))
  root.append(span({ class: 'sr-only' }, parts.label))
  // The full name for the eye only: screen readers already hear all of it.
  if (p.cut === 'tip') root.append(tipOf(studentNameTipId(), parts.text, doc))
  return root
}

/** A cut name's tooltip: the full name, for the eye only. */
function tipOf(id: string, text: string, doc: Document): HTMLSpanElement {
  const tip = tooltip(id, text, doc, 'below')
  tip.setAttribute('aria-hidden', 'true')
  return tip
}
