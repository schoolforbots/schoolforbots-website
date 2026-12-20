import { site } from '../../config/site'
import { schoolDateWeekday, schoolParts } from '../school/time'
import { watchCampus } from './feed'
import { renderPreview } from './preview'
import { storyLink, type StoryLink } from './story-link'
import type { Summary } from './summary'

export function mountLivePreview(): void {
  const root = document.querySelector<HTMLElement>('[data-live-preview]')
  if (!root) return
  const day = document.querySelector<HTMLElement>('[data-next-school-day]')
  const strip = document.querySelector<HTMLElement>('[data-status-strip]')
  let summary: Summary | undefined
  let story: StoryLink | undefined
  const update = () => {
    const node = root.querySelector<HTMLElement>('[data-live-context]')
    if (!node || !summary) return
    if (summary.state === 'quiet') {
      root.setAttribute('href', story?.href ?? '/library/')
      root.querySelector('[data-live-action]')!.textContent = story ? '看图猜题' : '看往期课程'
      root.querySelector('[data-live-count]')!.textContent = story?.title ?? '现在校园里很安静'
    }
    const next = new Date(day?.dataset.nextOpening || '')
    const now = new Date()
    let message = ''
    if (strip?.dataset.maintenance === 'true') message = '学校正在维护'
    else if (summary.state === 'quiet') {
      if (day?.dataset.state === 'none') message = '学校正在放假，开学时间待定'
      else if (next > now) message = schoolDateWeekday(next, now) + ' ' + schoolParts(next).clock + ' 教室开门'
    }
    if (node.textContent !== message) node.textContent = message
  }
  const observer = new MutationObserver(update)
  const checkStory = storyLink(link => { story = link; update() })
  for (const el of [day, strip]) if (el) observer.observe(el, { attributes: true })
  watchCampus({ api: site.api, timeoutMs: site.statusTimeoutMs, fetch: (input, init) => fetch(input, init) }, 30_000, scene => {
    summary = renderPreview(root, scene, new Date())
    checkStory(summary.state === 'quiet', scene.generatedAt)
    update()
  })
}
