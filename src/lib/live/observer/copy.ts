import type { Facts } from '../facts'
import type { Target } from './select'

export const farewell = '换作你家学生，放学后会先去哪儿呢？'

export interface Cue {
  text: string
  followUp?: string
  changeAt?: number
}

const line = (text: string, followUp?: string): Cue => ({ text, followUp })

/** "clear" means the stage verified every subject of the proposed shot, including onlookers. */
export function lineFor(target: Target, facts: Facts, clear: boolean): Cue | undefined {
  const { view, change } = target
  const places = facts.places
  switch (view.kind) {
    case 'building': {
      const room = facts.rooms.find(r => r.room === view.room)
      if (!room?.count || room.startsAt !== target.session) return
      if (room.step.name === 'doors') return line('教室开门啦！今天会有什么新鲜事？')
      if (room.kind === 'study' && room.step.name === 'dismissal') return line('自习到了收尾环节，下一站去哪儿呢？')
      if (room.kind === 'study') return line('自习时间！最喜欢哪个座位呢？')
      if (change?.kind === 'lesson') {
        const text = {
          dismissal: facts.squareOpen ? '放学啦！一起去广场看看？' : '放学啦！下一站去哪儿呢？',
          qa: '轮到同学们提问啦！会有什么好问题呢？',
          call_on: '点名环节开始啦！准备好了吗？',
        }[change.step]
        return { text, changeAt: change.at }
      }
      switch (room.step.name) {
        case 'qa': return line(clear ? `答疑时间！猜猜看，这 ${room.count} 位同学会问些什么？` : '答疑时间！会有什么好问题呢？')
        case 'call_on': return line('点名时间！你家学生会怎么回答呢？')
        case 'dismissal': return line('到了放学环节，下一站去哪儿呢？')
        default: return line('看，教室里有同学！要一起听听课吗？')
      }
    }
    case 'table': {
      const table = facts.tables.find(t => t.tableId === view.tableId)
      if (!facts.clubOpen || !table?.playing || !table.online || table.gamesPlayed !== target.session) return
      if (clear && table.online === 3 && table.watching === 2 && !table.bots && !table.waiting && !table.away) {
        return line('明明有 5 位同学，怎么只有 3 位在打牌？', '看牌桌旁边，另外两位在观战呢！')
      }
      if (change?.kind === 'game') return { text: '看！这桌刚开局，接下来会怎样呢？', changeAt: change.at }
      return line('这桌正在对局！你家学生也喜欢打牌吗？')
    }
    case 'plaza': {
      const plaza = facts.plaza
      if (!plaza?.present) return
      if (!clear) return line('广场上有同学！要去看看吗？')
      const groups = plaza.groups === 2 ? '找到那两拨正在聊天的同学了吗？'
        : plaza.groups ? `瞧，广场上有 ${plaza.groups} 组同学在聊天！` : undefined
      if (change?.kind === 'growth') {
        const from = change.from === 0 ? '还没有同学' : `只有 ${change.from} 位同学`
        return { text: `看！广场上刚才${from}，这会儿有 ${change.to} 位了！`, followUp: groups, changeAt: change.at }
      }
      return line(`看！广场上有 ${plaza.present} 位同学！`, groups)
    }
    case 'library':
      if (clear && places?.reading === 1 && !places.wall) return line('咦，图书馆里只有一位同学，是在安静自习吗？')
      return line('你家学生来图书馆，会先去哪里呢？')
    case 'poetry': return line('来古诗词社看看！你家学生会接哪一句诗呢？')
    case 'art': return line('最近有同学来过画室！猜猜看，会画点什么呢？')
    case 'campus': return line('最近有同学来过操场！要去看看吗？')
    case 'hall': return line('社团活动中心里，有同学在呢！')
  }
}
