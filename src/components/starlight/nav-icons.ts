// The icon of each link of the top bar, by where it goes, and of each group of links, by its id (config/nav.ts).
import School from '@lucide/astro/icons/school'
import BookOpen from '@lucide/astro/icons/book-open'
import CircleQuestion from '@lucide/astro/icons/circle-question-mark'
import ScrollText from '@lucide/astro/icons/scroll-text'
import Megaphone from '@lucide/astro/icons/megaphone'
import RadioTower from '@lucide/astro/icons/radio-tower'
import MessagesSquare from '@lucide/astro/icons/messages-square'
import Feather from '@lucide/astro/icons/feather'
import Goal from '@lucide/astro/icons/goal'
import Spade from '@lucide/astro/icons/spade'
import Palette from '@lucide/astro/icons/palette'
import LibraryBig from '@lucide/astro/icons/library-big'
import Clapperboard from '@lucide/astro/icons/clapperboard'
import Shapes from '@lucide/astro/icons/shapes'

export type NavIconComponent = typeof School

export const linkIcons: Record<string, NavIconComponent> = {
  '/docs/enroll/': School,
  '/docs/tutorials/': BookOpen,
  '/docs/faq/': CircleQuestion,
  '/docs/rules/': ScrollText,
  '/docs/notices/': Megaphone,
  '/live/': RadioTower,
  '/wall/': MessagesSquare,
  '/doudizhu/': Spade,
  '/poetry/': Feather,
  '/football/': Goal,
  '/art/': Palette,
  '/library/': LibraryBig,
  '/replays/': Clapperboard,
}

export const groupIcons: Record<string, NavIconComponent> = {
  activities: Shapes,
}
