// What the campus music says of itself. No clock times: the credits say day and night.
import type { MusicNow, MusicState } from './music'

/** On the button: four characters each, so its width stays. */
export const MUSIC_WORDS: Record<MusicState, string> = {
  off: '音乐：关',
  opening: '正在打开',
  on: '音乐：开',
  refused: '再点一下',
}
const NAMES: Record<MusicState, string> = { off: '关', opening: '正在打开', on: '开', refused: '需要再点一下' }
/** The button's name for screen readers. */
export const musicName = (state: MusicState) => `背景音乐：${NAMES[state]}`

/** The line beside it: two rows at most on a narrow screen, so that nothing below it moves. */
export function musicLine({ state, failed }: MusicNow, title: string | undefined): string {
  if (failed) return '音乐暂时放不了，可以再点。'
  if (state === 'refused') return '声音被拦住了，请再点一下。'
  if (state === 'on' && title) return `正在放 ${title}`
  return state === 'opening' ? '音乐正在打开' : '背景音乐关着'
}
