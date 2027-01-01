// One <audio> behind one volume knob. Every fade is written down for the audio clock, which goes on when the page's
// own timers are slowed down in the background.

/** The browser gave no answer to "play" in this time: as good as a refusal. */
export const ANSWER_MS = 3000
export const FADE_IN_S = 1
const STEP_MS = 20
/** From the first sample to the ear: until then nobody should be told that it plays. */
const REACH_MS = 200
/** A browser that leaves the page for its cache pauses the music itself, and says that it leaves only then. */
const LEAVING_MS = 300

export type Started = 'playing' | 'refused' | 'stopped'

export interface Sound {
  /** Plays a file from `at` seconds, from silence up. `stopped`: something else was asked for meanwhile. Throws when it cannot be played. */
  start(file: Blob, at: number): Promise<Started>
  /** Down to silence in this many seconds, then still. Done when it is. */
  stop(fade: number): Promise<void>
  position(): number
}

/** `cutOff`: it stopped by itself, by a media key say, or broke. */
export function pageSound(cutOff: (broken: boolean) => void): Sound {
  let audio: HTMLAudioElement | undefined
  let context: AudioContext
  let knob: GainNode
  let loaded: Blob | undefined
  let address = ''
  /** The last thing asked for; whatever finds itself no longer the last gives way. */
  let turn = 0
  let audible = false
  let ramp = { from: 0, to: 0, begin: 0, end: 0 }

  function open(): HTMLAudioElement {
    if (audio) return audio
    audio = new Audio()
    audio.loop = true
    context = new AudioContext()
    knob = context.createGain()
    knob.gain.value = 0
    context.createMediaElementSource(audio).connect(knob).connect(context.destination)
    audio.addEventListener('pause', async () => {
      const own = turn
      if (!audible) return
      await wait(LEAVING_MS)
      if (own === turn && audio!.paused) cutOff(false)
    })
    audio.addEventListener('error', () => audible && cutOff(true))
    return audio
  }

  function volume(now: number): number {
    const { from, to, begin, end } = ramp
    return now >= end ? to : from + ((to - from) * (now - begin)) / (end - begin)
  }
  function turnTo(to: number, seconds: number) {
    const begin = context.currentTime
    const from = volume(begin)
    ramp = { from, to, begin, end: begin + seconds }
    knob.gain.cancelScheduledValues(0)
    knob.gain.setValueAtTime(from, begin)
    knob.gain.linearRampToValueAtTime(to, begin + seconds)
  }

  const wait = (ms: number) => new Promise<void>((go) => setTimeout(go, ms))

  return {
    async start(file, at) {
      const own = ++turn
      const element = open()
      const other = loaded !== file
      if (other || element.paused) turnTo(0, 0)
      if (other) {
        if (address) URL.revokeObjectURL(address)
        address = URL.createObjectURL(file)
        element.src = address
        loaded = file
      }
      // Still on its way down, it only turns round.
      if (other || element.paused) element.currentTime = at
      const late = performance.now() + ANSWER_MS
      const answer = Promise.all([element.play(), context.resume()]).then(
        () => 'yes' as const,
        (error: unknown) => error as DOMException,
      )
      const said = await Promise.race([answer, wait(ANSWER_MS)])
      if (own !== turn) return 'stopped'
      if (said !== 'yes') {
        element.pause()
        if (!said || said.name === 'NotAllowedError') return 'refused'
        throw said
      }
      turnTo(1, FADE_IN_S)
      // Playing is when it moves.
      for (const from = element.currentTime; element.currentTime === from; ) {
        await wait(STEP_MS)
        if (own !== turn) return 'stopped'
        if (performance.now() > late) {
          element.pause()
          return 'refused'
        }
      }
      audible = true
      await wait(REACH_MS)
      return own === turn ? 'playing' : 'stopped'
    },
    async stop(fade) {
      if (!audio) return
      const own = ++turn
      if (!audible) return audio.pause()
      audible = false
      turnTo(0, fade)
      await wait(fade * 1000 + STEP_MS)
      if (own !== turn) return
      audio.pause()
      void context.suspend()
    },
    position: () => audio?.currentTime ?? 0,
  }
}
