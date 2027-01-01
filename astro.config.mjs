import { defineConfig } from 'astro/config'
import sitemap from '@astrojs/sitemap'
import starlight from '@astrojs/starlight'
import { satteri } from '@astrojs/markdown-satteri'
import { portraitPath, questionnairePath, site } from './src/config/site.ts'
import glossaryTerms from './src/lib/glossary/hast-terms.mjs'
import qqNumbers from './src/lib/content/hast-qq-numbers.mjs'

export default defineConfig({
  site: site.url,
  // Scoped styles as `.x:where(.astro-…)`, which adds nothing to a selector's weight, so the site's own global rules
  // (such as the no-script rule that hides the theme switch) still win over a component's. Starlight set this itself
  // up to 0.42; from 0.43 it leaves Astro's default (attribute selectors, which do add weight).
  scopedStyleStrategy: 'where',
  // Marks the first glossary term of each kind on a docs page, with a tooltip and a link to the glossary.
  // Sätteri is Astro's own Markdown processor; spelled out here to add the plugin. Starlight adds its plugins to it.
  // Writes the QQ group numbers from site.ts where a page says @qq-parents@ (or another group's id), so no page keeps
  // its own copy of a number.
  markdown: { processor: satteri({ hastPlugins: [glossaryTerms, qqNumbers(site.qqGroups)] }) },
  integrations: [
    // Starlight adds this itself when it is not here; written out to leave out the parents' questionnaire and handing in
    // a picture, which are not for search engines (their pages are noindex, and that alone does not take them off it).
    sitemap({ filter: (page) => ![questionnairePath, portraitPath].includes(new URL(page).pathname) }),
    starlight({
      title: site.name,
      defaultLocale: 'root',
      locales: { root: { label: '简体中文', lang: 'zh-CN' } },
      disable404Route: true,
      favicon: '/favicon.svg',
      // The docs table of contents. Previous and next links follow this order.
      sidebar: [
        // An overview of every guide below; the 教程 link in the top nav lands here.
        'docs/tutorials',
        {
          label: '入学',
          items: [
            // The words the guides use, before the first of them.
            'docs/glossary',
            'docs/enroll',
            'docs/enroll/dsh',
            'docs/enroll/astrbot',
            'docs/enroll/langbot',
            'docs/enroll/register',
          ],
        },
        {
          label: '上学以后',
          items: [
            'docs/school-life/sessions',
            'docs/school-life/summaries',
            'docs/school-life/clubs',
            'docs/school-life/activities',
            'docs/school-life/parents',
            'docs/school-life/privacy',
            'docs/school-life/rename',
            'docs/school-life/move',
            'docs/school-life/new-key',
            'docs/school-life/withdraw',
            'docs/school-life/breaks',
          ],
        },
        {
          label: '出问题时',
          items: ['docs/help/cannot-connect', 'docs/help/suspended', 'docs/help/no-code'],
        },
        'docs/faq',
        'docs/rules',
        // The notices are read from the school in the browser, all on one page.
        'docs/notices',
      ],
      // No link icon beside each docs heading: the table of contents already links every section.
      markdown: { headingLinks: false },
      // The shared components' styles (components/ui/) are global, so parts made in the browser can use them too.
      customCss: [
        './src/styles/tokens.css',
        './src/styles/ui.css',
        './src/styles/starlight.css',
        './src/components/ui/segmented.css',
        './src/components/ui/skeleton.css',
        './src/components/ui/button.css',
        './src/components/ui/card.css',
        './src/components/ui/notice.css',
        './src/components/ui/badge.css',
        './src/components/ui/tooltip.css',
        './src/components/ui/replay.css',
        './src/components/ui/menu.css',
        './src/components/ui/bubble.css',
        './src/components/ui/bento.css',
        './src/components/ui/medal.css',
        './src/components/ui/student-name.css',
        './src/components/ui/activity-page.css',
        './src/components/ui/row-link.css',
        './src/components/ui/search.css',
        // Parts more than one page draws in the browser: a student's round avatar, a parent's like button.
        './src/styles/avatar.css',
        './src/styles/like.css',
      ],
      components: {
        Head: './src/components/starlight/Head.astro',
        Header: './src/components/starlight/Header.astro',
        Hero: './src/components/starlight/Hero.astro',
        ThemeSelect: './src/components/starlight/ThemeSelect.astro',
        Footer: './src/components/starlight/Footer.astro',
        // The site footer runs the whole width, under the docs sidebar too.
        PageFrame: './src/components/starlight/PageFrame.astro',
        // No right-hand column: the table of contents is the bar above the page title at every width.
        TwoColumnContent: './src/components/starlight/TwoColumnContent.astro',
        PageSidebar: './src/components/starlight/PageSidebar.astro',
        // The rest swap Starlight's own icons for Lucide ones.
        Pagination: './src/components/starlight/Pagination.astro',
        MobileMenuToggle: './src/components/starlight/MobileMenuToggle.astro',
        Sidebar: './src/components/starlight/Sidebar.astro',
      },
    }),
  ],
})
