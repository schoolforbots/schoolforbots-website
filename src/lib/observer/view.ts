import assets from '../../data/school-assets.json'
import { pixelArt } from '../art/art-mount'
import { campusImage } from '../live/scene'
import { schoolDate, schoolDateTime } from '../school/time'
import { markBusy } from '../ui/skeleton'
import { participantLegend } from '../ui/participant-legend'
import type { Activity, Frame, Sample } from './protocol'
import { activityName, roomName, type Spot } from './tour'

/** Everything on screen at one moment. Picture, legend and words change together or not at all. */
export interface Scene {
  picture?:
    | { kind: 'campus'; sample: Sample; spot?: Spot; close?: boolean; wordsOnly?: boolean }
    | { kind: 'room'; sample: Sample; activity: Activity }
    | { kind: 'art'; frame: Frame }
  /** Stands where the picture would be. */
  message?: string
  loading?: boolean
  title?: string
  line?: string
}

/* --- Pictures, shown only once decoded and of the size the manifest gives. --- */

const { width, height } = assets.campus
const DECODE_MS = 4500

export const campusPicture = (s: Sample) => campusImage(new Date(s.sampledAt))
export function roomPicture(a: Activity, s: Sample) {
  const room = a.place === 'square' ? assets.rooms.plaza : assets.rooms.classroom
  return campusImage(new Date(s.sampledAt), room.scenes)
}

export function pictures() {
  const all = new Map<string, { image: HTMLImageElement; state: 'loading' | 'ready' | 'failed' }>()
  return {
    /** Starts loading at the first call. */
    state(src: string) {
      let entry = all.get(src)
      if (!entry) {
        const image = new Image(width, height)
        const added = (entry = { image, state: 'loading' as 'loading' | 'ready' | 'failed' })
        all.set(src, added)
        const settle = (state: 'ready' | 'failed') => {
          clearTimeout(timer)
          if (added.state === 'loading') added.state = state
        }
        const timer = setTimeout(() => settle('failed'), DECODE_MS)
        image.src = src
        image.decode().then(
          () => settle(image.naturalWidth === width && image.naturalHeight === height ? 'ready' : 'failed'),
          () => settle('failed'),
        )
      }
      return entry.state
    },
    /** The decoded picture itself, so it is on screen in the same frame as its words. */
    image: (src: string) => all.get(src)!.image,
    /** Lets a failed picture be tried again. */
    forget() {
      for (const [src, { state }] of all) if (state === 'failed') all.delete(src)
    },
  }
}

/* --- The page. --- */

const say = (node: HTMLElement, words = '') => {
  if (node.textContent !== words) node.textContent = words
}
const seconds = (at: number) => String(new Date(at).getUTCSeconds()).padStart(2, '0')

export type Pictures = ReturnType<typeof pictures>

export function mountView(root: HTMLElement, images: Pictures) {
  const get = <T extends HTMLElement = HTMLElement>(name: string) => root.querySelector<T>(`[data-${name}]`)!
  const screen = get('screen')
  const campus = get('campus')
  const camera = get('camera')
  const mark = get('mark')
  const spotName = get('spot')
  const room = get('room')
  const art = get('art')
  const skeleton = get('skeleton')
  let skeletonTimer = 0
  let loading = false
  let shownRoom = ''
  let shownArt = ''

  function busy(on: boolean) {
    if (on === loading) return
    loading = on
    clearTimeout(skeletonTimer)
    markBusy(screen, on)
    skeleton.hidden = true
    if (on) skeletonTimer = window.setTimeout(() => (skeleton.hidden = false), 250)
  }

  function render({ picture, message, loading = false, title, line }: Scene) {
    const kind = picture?.kind
    const sample = picture && 'sample' in picture ? picture.sample : undefined

    const overview = picture?.kind === 'campus' && !picture.wordsOnly ? picture : undefined
    campus.hidden = !overview
    if (overview) {
      const src = campusPicture(overview.sample)
      const image = images.image(src)
      if (camera.firstElementChild !== image) {
        image.alt = '校园全景'
        camera.querySelector('img')?.remove()
        camera.prepend(image)
      }
      const { spot, close = false } = overview
      mark.hidden = spotName.hidden = !spot
      if (spot) {
        const [x, y, w, h] = spot.frame
        const set = (name: string, value: number) => camera.style.setProperty(name, String(value))
        for (const [name, value] of Object.entries({ '--x': x, '--y': y, '--w': w, '--h': h })) set(name, value)
        set('--label-x', spot.labelAt[0])
        set('--label-y', spot.labelAt[1])
        // As close as the whole frame still fits in the picture's own width and height.
        set('--fit', 0.88 / Math.max(w, h))
        say(spotName, spot.name)
      }
      camera.toggleAttribute('data-close', !!spot && close)
    }

    room.hidden = kind !== 'room'
    if (picture?.kind === 'room') {
      const { activity: a, sample } = picture
      const src = roomPicture(a, sample)
      const key = [src, roomName(a), a.kind, a.count].join()
      if (key !== shownRoom) {
        const image = images.image(src)
        image.alt = roomName(a) + '的场景图'
        if (room.firstElementChild === image) room.lastElementChild!.remove()
        else room.replaceChildren(image)
        room.append(participantLegend(roomName(a), activityName(a), a.count))
      }
      shownRoom = key
    } else if (shownRoom) {
      room.replaceChildren()
      shownRoom = ''
    }

    art.hidden = kind !== 'art'
    if (picture?.kind === 'art') {
      if (picture.frame.groupId !== shownArt) art.replaceChildren(pixelArt(picture.frame.rows, '美术社的一幅像素画'))
      shownArt = picture.frame.groupId
    } else if (shownArt) {
      art.replaceChildren()
      shownArt = ''
    }

    const badge = get('kind')
    badge.hidden = !picture
    say(badge, kind === 'art' ? '回顾 · 猜画' : picture ? '现场' : '')
    if (picture?.kind === 'art') {
      const { eventAt, serverNow, createdOn } = picture.frame
      const now = new Date(serverNow)
      say(get('time'), '回顾，记录于 ' + schoolDateTime(new Date(eventAt), now))
      say(get('date'), '创作于 ' + schoolDate(new Date(createdOn + 'T12:00:00+08:00'), now))
    } else {
      const at = sample && schoolDateTime(new Date(sample.sampledAt), new Date(sample.serverNow))
      say(get('time'), sample ? `现场，采样于 ${at}:${seconds(sample.sampledAt)}` : '')
      say(get('date'))
    }
    say(get('message'), message)
    get('message').hidden = !message
    say(get('tour-caption'), title)
    say(get('narration'), line)
    busy(loading && !picture && !message)
  }

  return { get, screen, render }
}
