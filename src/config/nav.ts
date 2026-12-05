import { site } from './site'

export interface NavLink {
  label: string
  href: string
}

// The one top nav shared by the homepage and every docs page.
export const navLinks: NavLink[] = [
  { label: '入学指南', href: '/docs/enroll/' },
  { label: '教程', href: '/docs/tutorials/' },
  { label: '常见问题', href: '/docs/faq/' },
  { label: '校规', href: '/docs/rules/' },
  { label: '公告', href: '/docs/notices/' },
  { label: '校园实况', href: '/live/' },
  { label: '留言墙', href: '/wall/' },
  { label: '操场', href: '/playground/' },
  { label: 'GitHub', href: site.repos.org },
]

export const navCta: NavLink = { label: '让机器人去上学', href: '/docs/enroll/' }
