import DefaultTheme from 'vitepress/theme'
import { h, watch } from 'vue'
import { useData } from 'vitepress'
import type { EnhanceAppContext } from 'vitepress'
import './style/index.css'
import { STORAGE_KEYS } from '../shared'
import {
  NotFound,
  LanguageMenu,
  LanguagePrompt,
  SiteFooter,
  ProjectNavBarTitle,
  ProjectGitHubLink,
  ProjectSearch,
  ProjectGrid,
  CliCommand,
  GoPlaygroundButton,
  Breadcrumb
} from './components'

/**
 * CyberGo theme entry.
 *
 * Every Layout-slot component below (ProjectNavBarTitle, ProjectGitHubLink,
 * LanguageMenu, …) is pure Vue: it reads the current route reactively via a
 * composable and renders the right value, with NO post-render DOM surgery
 * against VitePress internals. See composables/useProjectContext.ts.
 *
 * The only setup() side effect is persisting the user's language choice
 * (cookie + localStorage) so the browser-language prompt and the dev
 * bare-path redirect can read it on the next visit.
 */
export default {
  extends: DefaultTheme,
  enhanceApp({ app }: EnhanceAppContext) {
    // ProjectGrid is registered globally so the homepage markdown can use
    // `<ProjectGrid lang="zh" />` directly, data-driven from PROJECT_META.
    app.component('ProjectGrid', ProjectGrid)
    // Content-facing interactive components, usable in any markdown body.
    app.component('CliCommand', CliCommand)
    app.component('GoPlaygroundButton', GoPlaygroundButton)
  },
  Layout: () => {
    return h(DefaultTheme.Layout, null, {
      'not-found': () => h(NotFound),
      // Sole visible navbar title (native siteTitle span hidden via CSS).
      'nav-bar-title-after': () => h(ProjectNavBarTitle),
      // Project-scoped search flush against the LEFT of the nav menu
      // ("Projects" dropdown). This slot is the FIRST child of `.content-body`
      // (a `justify-content: flex-end` flex container), and the trigger's
      // `margin-left: auto` (style/search.css) absorbs all free space to its LEFT,
      // packing it against the menu that follows. The prerequisite —
      // overrides.css hiding VitePress's empty `flex-grow: 1` .VPNavBarSearch wrapper
      // (flex-grow resolves before auto margins) — is documented in style/overrides.css.
      // Native search is intentionally unset in config.mts;
      // ProjectSearch is the sole search surface.
      'nav-bar-content-before': () => h(ProjectSearch, { variant: 'bar' }),
      // Project-aware GitHub link + unified language switcher on the right.
      // The native social-links cluster (which only held GitHub) is hidden
      // via CSS.
      'nav-bar-content-after': () => [h(ProjectGitHubLink), h(LanguageMenu, { variant: 'bar' })],
      'nav-screen-content-after': () => [
        h(ProjectSearch, { variant: 'screen' }),
        h(LanguageMenu, { variant: 'screen' })
      ],
      'layout-top': () => h(LanguagePrompt),
      // Breadcrumb trail above the page <h1>. The composable hides it on
      // home / project-root / frontmatter `breadcrumb: false`.
      'doc-before': () => h(Breadcrumb),
      'layout-bottom': () => h(SiteFooter)
    })
  },
  setup() {
    const { lang } = useData()

    // Registered at setup level (client-only via the SSR guard) rather than
    // inside onMounted, so Vue owns the watcher's lifecycle and disposes it on
    // unmount automatically. The callback only ever runs in the browser, so no
    // window/document guard is needed inside it. Purpose: see the header doc.
    if (!import.meta.env.SSR) {
      watch(lang, (newLang) => {
        localStorage.setItem(STORAGE_KEYS.preference, newLang)
        document.cookie = `${STORAGE_KEYS.preference}=${newLang};path=/;max-age=31536000;samesite=lax;secure`
      })
    }
  }
}
