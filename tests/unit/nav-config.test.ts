import { describe, expect, it } from 'vitest'
import { activities, ACTIVITIES_LABEL, activityPages, isNavGroup, liveCampus, navItemLinks, navItems } from '../../src/config/nav'

describe('the top nav’s items', () => {
  it('one group, 课外活动, holds the clubs, the wall, the library and then the replays', () => {
    const groups = navItems.filter(isNavGroup)
    expect(groups).toEqual([activities])
    expect(activities.label).toBe(ACTIVITIES_LABEL)
    expect(ACTIVITIES_LABEL).toBe('课外活动')
    expect(activities.sections.map((s) => s.map((l) => [l.label, l.href]))).toEqual([
      [
        ['留言墙', '/wall/'],
        ['斗地主社', '/doudizhu/'],
        ['古诗词社', '/poetry/'],
        ['足球社', '/football/'],
        ['美术社', '/art/'],
        ['图书馆', '/library/'],
      ],
      [['回放', '/replays/']],
    ])
    expect(activities.sections[1][0].note).toBe('家长登录后看')
  })

  it('every link of the group has a short note', () => {
    for (const link of navItemLinks(activities)) {
      expect(link.note, link.label).toBeTruthy()
      expect(link.note!.length, link.label).toBeLessThanOrEqual(16)
    }
  })

  it('the rest of the bar stays plain links, the group between 校园实况 and GitHub', () => {
    expect(navItems.map((i) => i.label)).toEqual(['入学指南', '教程', '常见问题', '校规', '公告', '校园实况', '课外活动', 'GitHub'])
    expect(navItems.flatMap(navItemLinks).map((l) => l.href)).toHaveLength(7 + 7)
  })

  it('the activity pages’ quick menu: the live campus first, then the group’s sections, from the same links', () => {
    expect(navItems).toContain(liveCampus)
    expect(activityPages[0][0]).toBe(liveCampus)
    expect(activityPages.slice(0, 1).map((s) => s.slice(1))).toEqual(activities.sections.slice(0, 1))
    expect(activityPages.slice(1)).toEqual(activities.sections.slice(1))
  })
})
