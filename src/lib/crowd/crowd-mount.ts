// The room for the group photo on the homepage: none until the school says how many are in it (the `crowd` of its
// numbers), then as high as that many need, so that nothing below moves when they come. Who they are, their pictures
// and the rest of the code are asked for once a reader comes near.
import { firstStats } from '../school/stats-mount'
import { room } from './fit'

/** The most the school shows; with this many it may say how many more there are. */
const MOST = 300

export async function mountCrowd(root: HTMLElement): Promise<void> {
  const n = Math.min(MOST, (await firstStats)?.crowd ?? 0)
  if (n < 6) return
  const stage = root.querySelector<HTMLElement>('[data-stage]')!
  const keep = () => (stage.style.height = `${room(n, stage.clientWidth)}px`)
  root.hidden = false
  root.querySelector<HTMLElement>('[data-more]')!.hidden = n < MOST
  keep()
  addEventListener('resize', keep)
  const near = new IntersectionObserver(
    (seen) => {
      if (!seen.some((e) => e.isIntersecting)) return
      near.disconnect()
      import('./crowd').then((m) => m.gather(root)).catch(() => (root.hidden = true))
    },
    { rootMargin: '200px' },
  )
  near.observe(stage)
}
