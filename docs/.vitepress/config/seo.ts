import type { TransformContext, HeadConfig } from 'vitepress'
import { join } from 'node:path'
import { existsSync, readFileSync } from 'node:fs'
import {
  HOST,
  LANGS,
  LANGUAGES,
  PRIMARY_LANG,
  NON_PRIMARY_LANGS,
  PROJECTS,
  PROJECT_META,
  LOCALE_TO_SHORT,
  OGC_LOCALE,
  BARE_LANG_RE,
  LANG_PATH_RE,
  LANG_HOME_RE,
  LANG_PREFIX_RE,
  type Lang,
  type ProjectName
} from '../shared'
import { gitLastmod } from '../utils/git-mtime'
import { UI_LABELS } from './labels'
import { slugifyHeading } from './markdown'
import { extractBody } from '../utils/frontmatter'
import { categoryLabel } from '../locales/sidebars/builder'

// Minimal shape of a sitemap entry — only the fields we read/mutate in
// `transformItems`. Declared locally (rather than importing the `sitemap`
// package's SitemapItem, whose surface is larger and version-dependent) so this
// module stays decoupled from that dependency's exact type exports.
interface SitemapLink {
  lang: string
  url: string
}
interface SitemapItem {
  url: string
  links?: SitemapLink[]
  // Same union as the sitemap package's SitemapItem.lastmod — a narrower local
  // type breaks callback assignability. We only ever WRITE a W3C datetime string.
  lastmod?: string | number | Date
}

// ---------------------------------------------------------------------------
// JSON-LD structured data (schema.org)
// ---------------------------------------------------------------------------

// GitHub organization URL for Organization.sameAs — derived from the first
// project's repo URL in PROJECT_META instead of declaring yet another
// shared.ts constant (every repo lives under the same org).
const GITHUB_ORG_URL = PROJECT_META[PROJECTS[0]].github.replace(/\/[^/]+$/, '')

/** Serialize a schema.org node into a JSON-LD `<script>` head entry. */
function jsonLd(obj: Record<string, unknown>): HeadConfig {
  return ['script', { type: 'application/ld+json' }, JSON.stringify(obj)]
}

// Node @ids: TechArticle / SoftwareApplication cite the Organization via
// `author`/`publisher: { '@id': … }` instead of repeating it on every page.
const ORG_ID = `${HOST}/#organization`
const WEB_SITE_ID = `${HOST}/#website`

// One language-neutral brand sentence shared by both nodes (same spirit as the
// static og:image:alt below) — built per page, but the wording is not localized.
const SITE_DESCRIPTION = '高性能 Go 开源库集合 — High-Performance Go open-source libraries'

// Site-wide entities, rebuilt per page: the WebSite node carries the page's
// language (`inLanguage`), so the pair cannot be a shared constant.
function buildSiteGraph(lang: Lang): Record<string, unknown>[] {
  return [
    {
      '@type': 'Organization',
      '@id': ORG_ID,
      name: 'CyberGo',
      url: `${HOST}/`,
      logo: `${HOST}/logo.svg`,
      description: SITE_DESCRIPTION,
      sameAs: [GITHUB_ORG_URL]
    },
    {
      '@type': 'WebSite',
      '@id': WEB_SITE_ID,
      name: 'CyberGo',
      url: `${HOST}/`,
      description: SITE_DESCRIPTION,
      inLanguage: LANGUAGES[lang].lang
    }
  ]
}

// Sidebar group label for a docs directory (its `_category_.json` label),
// looked up via the sidebar builder so breadcrumb names share the sidebar's filesystem source.
// Cached: transformHead runs per page and sibling pages repeat the same directory segments.
const dirLabelCache = new Map<string, string>()
function directoryLabel(dirRel: string): string {
  let label = dirLabelCache.get(dirRel)
  if (label === undefined) {
    label = categoryLabel(join('docs', dirRel))
    dirLabelCache.set(dirRel, label)
  }
  return label
}

/** Question-shaped heading? (FAQPage candidates — never fabricated.) */
function isQuestionTitle(title: string): boolean {
  return /[?？]$/.test(title) || /吗$/.test(title) || /^(how|why|what)\b/i.test(title)
}

// ---------------------------------------------------------------------------
// FAQ answer text extraction (for FAQPage JSON-LD `Answer.text`)
// ---------------------------------------------------------------------------

// The FAQPage schema wants each Question to carry its answer text — a url-only
// Answer is flagged incomplete by rich-result validators. The answer is the
// first paragraph under the question heading in the page's markdown source
// (the FAQ authoring convention even opens it with a bold "答：" / "Answer:").
// The markdown is read once per FAQ page (cached; transformHead runs per page
// and each FAQ page asks for several of its own headings). Heading matching
// reuses the build's own slugifier (config/markdown.ts) so heading↔slug
// comparison is exact, and the frontmatter is stripped with the shared
// utils/frontmatter helper (no YAML dependency).

/** Answer text truncation: long enough for a rich result preview,
 *  short enough to keep the JSON-LD payload lean. */
const FAQ_ANSWER_MAX_CHARS = 500

const faqLinesCache = new Map<string, string[]>()
function faqSourceLines(relativePath: string): string[] {
  let lines = faqLinesCache.get(relativePath)
  if (lines === undefined) {
    lines = []
    try {
      lines = extractBody(readFileSync(join('docs', relativePath), 'utf8')).split(/\r?\n/)
    } catch {
      // Unreadable source (should not happen mid-build): every Answer on this
      // page degrades to url-only rather than failing the build.
    }
    faqLinesCache.set(relativePath, lines)
  }
  return lines
}

/** Strip inline markdown (images/links/code spans/emphasis/html tags)
 *  so the JSON-LD text is plain prose. */
function stripInlineMarkdown(s: string): string {
  return (
    s
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1') // image → alt text
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1') // link → link text
      .replace(/`([^`]*)`/g, '$1') // code span → inner text
      // NB: the `_`/`__` arms here also strip underscores in raw prose
      // (snake_case identifiers outside code spans). Deliberately left broad —
      // adding word boundaries (`\b_\b`) would silently stop stripping
      // mid-word emphasis and change Answer.text output; do not "fix" without
      // re-checking every FAQ page's extracted text.
      .replace(/(\*\*|__|\*|_|~~)/g, '') // emphasis markers
      .replace(/<[^>]+>/g, '') // raw html tags
      .trim()
  )
}

/**
 * First paragraph under the heading whose slug matches, as plain text (or
 * undefined when no prose paragraph is found — caller then omits `text`).
 * Skips code fences and table rows; any heading ends the section.
 */
function faqAnswerText(relativePath: string, slug: string): string | undefined {
  let inSection = false
  let inFence = false
  const paragraph: string[] = []
  for (const line of faqSourceLines(relativePath)) {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence // fence marker toggles; fenced content is skipped
      continue
    }
    if (inFence) continue
    const heading = /^(#{1,6})\s+(.*)$/.exec(line)
    if (heading) {
      if (inSection) break // next heading ends the section
      inSection = slugifyHeading(heading[2].trim()) === slug
      continue
    }
    if (!inSection) continue
    if (!line.trim()) {
      if (paragraph.length) break // blank line completes the paragraph
      continue
    }
    if (/^\s*\|/.test(line)) continue // table rows are not answer prose
    paragraph.push(line.trim())
  }
  const text = stripInlineMarkdown(paragraph.join(' '))
  if (!text) return undefined
  return text.length > FAQ_ANSWER_MAX_CHARS
    ? text.slice(0, FAQ_ANSWER_MAX_CHARS - 1).trimEnd() + '…'
    : text
}

/**
 * BreadcrumbList for a content page, built from its path segments: language
 * home → project → section directories → leaf. The project segment follows
 * the nav convention (`p.toUpperCase()`, see labels.ts buildNav), other
 * directories reuse the sidebar's `_category_.json` labels, and the leaf is
 * the frontmatter title cut at the first `|` (drops the SEO title suffix). A
 * directory's own index page skips the leaf crumb — the directory crumb
 * already points at it.
 */
function buildBreadcrumbList(
  relativePath: string,
  lang: Lang,
  canonical: string,
  fmTitle: string
): Record<string, unknown> | null {
  const segs = relativePath.replace(/(?:index)?\.md$/, '').split('/')
  if (segs.length < 2) return null // language home / bare page — no trail to build

  const items: Record<string, unknown>[] = [
    {
      '@type': 'ListItem',
      position: 1,
      // The zh home canonicalizes to the root `/`; other languages use their
      // own /{lang}/ landing (matches the canonical/hreflang policy above).
      name: UI_LABELS[lang].breadcrumbHome,
      item: lang === PRIMARY_LANG ? `${HOST}/` : `${HOST}/${lang}/`
    }
  ]
  let dirUrl = `/${lang}`
  segs.slice(1, -1).forEach((seg, i) => {
    dirUrl += `/${seg}`
    const name = (PROJECTS as readonly string[]).includes(seg)
      ? seg.toUpperCase()
      : directoryLabel(segs.slice(0, i + 2).join('/'))
    items.push({ '@type': 'ListItem', position: items.length + 1, name, item: `${HOST}${dirUrl}/` })
  })
  if (!/(^|\/)index\.md$/.test(relativePath)) {
    items.push({
      '@type': 'ListItem',
      position: items.length + 1,
      name: fmTitle.split('|')[0].trim(),
      item: canonical
    })
  }
  return { '@type': 'BreadcrumbList', itemListElement: items }
}

/**
 * Project overview page? Exactly `/{lang}/{project}` — one project segment and
 * nothing deeper. Language homes (`/{lang}/`) and inner pages
 * (`/{lang}/{project}/…`) never match.
 */
function projectOverview(path: string): ProjectName | undefined {
  const m = LANG_PATH_RE.exec(path)
  if (!m) return undefined
  const segs = (m[2] ?? '').split('/').filter(Boolean)
  if (segs.length !== 1) return undefined
  const seg = segs[0]
  return (PROJECTS as readonly string[]).includes(seg) ? (seg as ProjectName) : undefined
}

/** SoftwareApplication for a project overview page; org refs resolve inside the same @graph. */
function buildSoftwareApplication(
  p: ProjectName,
  lang: Lang,
  canonical: string
): Record<string, unknown> {
  const meta = PROJECT_META[p]
  return {
    '@type': 'SoftwareApplication',
    name: `CyberGo ${p.toUpperCase()}`,
    description: meta.desc[lang],
    url: canonical,
    featureList: meta.features[lang],
    applicationCategory: 'DeveloperApplication',
    operatingSystem: 'Cross-platform',
    programmingLanguage: 'Go',
    codeRepository: meta.github,
    license: 'https://opensource.org/licenses/MIT',
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    author: { '@id': ORG_ID },
    publisher: { '@id': ORG_ID },
    inLanguage: LANGUAGES[lang].lang
  }
}

// Chinese homepage is served at two URLs: the root `/` (the canonical one) and
// `/zh/` (kept for VitePress locale structure / nav). Both must collapse onto
// `/` so search engines do not see duplicate content.
function isZhHomePath(path: string): boolean {
  return path === '/' || path === '/zh/'
}

/** Page URLs are advertised in the form production actually answers 200
 *  with: dist layout is foo/index.html and nginx 301s /foo → /foo/, so every
 *  canonical/hreflang/sitemap/og URL carries a trailing slash. Applied to
 *  OUTPUT strings only — the internal `path` keeps its cleanUrls shape
 *  (FAQ detection, projectOverview, isZhHomePath all depend on it). */
function dirForm(url: string): string {
  return url.endsWith('/') ? url : `${url}/`
}

// Per-page SEO: canonical, hreflang, dynamic OG/Twitter
export function transformHead(ctx: TransformContext) {
  const { pageData } = ctx
  const relativePath = pageData.relativePath
  const path = '/' + relativePath.replace(/(?:index)?\.md$/, '')

  const head: HeadConfig[] = []

  // 404 page: noindex, skip all other SEO tags
  if (relativePath === '404.md') {
    head.push(['meta', { name: 'robots', content: 'noindex' }])
    return head
  }

  // The root `/` is the static Chinese homepage (primary language). There is
  // no client-side language redirect anymore — users switch languages via the
  // nav language menu. hreflang tells search engines about every language
  // version, and the `/zh/` mirror canonicalizes back to `/`.
  const zhHome = isZhHomePath(path)

  // Canonical — the Chinese homepage (both `/` and `/zh/`) canonicalizes to
  // the root `/` so the two identical pages do not compete. Everything else
  // is advertised in dir form (trailing slash — see dirForm), matching what
  // production answers 200 with. og:url / JSON-LD / breadcrumb leaf reuse
  // `canonical`, so they follow automatically.
  const canonical = zhHome ? `${HOST}/` : dirForm(`${HOST}${path}`)
  head.push(['link', { rel: 'canonical', href: canonical }])

  // AI/agent discovery: the raw Markdown source for this page (mirrored to
  // dist/ by scripts/generate-md-mirror.ts). Complementary to /llms.txt —
  // per-page precision instead of a site-wide dump.
  head.push(['link', { rel: 'alternate', type: 'text/markdown', href: `${HOST}/${relativePath}` }])

  // Any homepage (root `/` or a `/{lang}/` landing page): the Chinese
  // counterpart is the canonical root `/`, and x-default → `/`. Inner pages
  // map each language at the same sub-path instead.
  const isHome = path === '/' || LANG_HOME_RE.test(path)
  if (isHome) {
    head.push(['link', { rel: 'alternate', hreflang: PRIMARY_LANG, href: `${HOST}/` }])
    for (const altLang of NON_PRIMARY_LANGS) {
      head.push(['link', { rel: 'alternate', hreflang: altLang, href: `${HOST}/${altLang}/` }])
    }
    head.push(['link', { rel: 'alternate', hreflang: 'x-default', href: `${HOST}/` }])
  } else {
    // Language sub-pages (incl. inner pages): generate alternates for every
    // language; x-default points to the Chinese version (site default).
    // subPath stays in internal shape here (no trailing slash on leaves) —
    // dirForm applies only to the emitted href.
    const langMatch = LANG_PATH_RE.exec(path)
    if (langMatch) {
      const subPath = langMatch[2] || ''
      for (const altLang of LANGS) {
        head.push([
          'link',
          { rel: 'alternate', hreflang: altLang, href: `${HOST}/${altLang}${dirForm(subPath)}` }
        ])
      }
      head.push([
        'link',
        { rel: 'alternate', hreflang: 'x-default', href: `${HOST}/zh${dirForm(subPath)}` }
      ])
    }
  }

  // Dynamic og:locale based on page language (root defaults to Chinese)
  const langFromPath = LANG_PREFIX_RE.exec(path)
  const currentLang = (langFromPath ? langFromPath[1] : PRIMARY_LANG) as Lang
  const locale = OGC_LOCALE[currentLang]
  const altLocales = Object.entries(OGC_LOCALE)
    .filter(([lang]) => lang !== currentLang)
    .map(([, loc]) => loc)
  head.push(['meta', { property: 'og:locale', content: locale }])
  for (const altLocale of altLocales) {
    head.push(['meta', { property: 'og:locale:alternate', content: altLocale }])
  }

  // Dynamic OG and Twitter tags from frontmatter. Fallbacks are language-aware:
  // a localized page missing frontmatter should not advertise itself in Chinese.
  // The per-locale `description` (from UI_LABELS) is the single source for the
  // fallback both here and for the VitePress locale `description` meta.
  const fmTitle = pageData.frontmatter?.title
  const fmDesc = pageData.frontmatter?.description
  const labelDesc = UI_LABELS[currentLang].description

  const ogTitle = fmTitle || `CyberGo - ${labelDesc}`
  const ogDesc = fmDesc || labelDesc

  // og:type mirrors the TechArticle condition below (a titled content page,
  // not a landing page) so the OG card type and the JSON-LD @type agree.
  const isArticle = !isHome && !!fmTitle
  head.push(['meta', { property: 'og:type', content: isArticle ? 'article' : 'website' }])
  head.push(['meta', { property: 'og:title', content: ogTitle }])
  head.push(['meta', { property: 'og:description', content: ogDesc }])
  head.push(['meta', { property: 'og:url', content: canonical }])
  head.push(['meta', { name: 'twitter:title', content: ogTitle }])
  head.push(['meta', { name: 'twitter:description', content: ogDesc }])

  // JSON-LD (@graph): Organization + WebSite on every page; TechArticle /
  // BreadcrumbList on content pages (a frontmatter title, not a landing
  // page); FAQPage on /faq/ routes that actually have question-shaped
  // headings; SoftwareApplication only on project overview pages.
  // JSON.stringify keeps the payload a single text node — no raw
  // newlines, no </script> escaping concerns.
  const graph = [...buildSiteGraph(currentLang)]
  if (isArticle) {
    const article: Record<string, unknown> = {
      '@type': 'TechArticle',
      headline: fmTitle,
      description: ogDesc,
      url: canonical,
      inLanguage: LANGUAGES[currentLang].lang,
      author: { '@id': ORG_ID },
      publisher: { '@id': ORG_ID },
      image: `${HOST}/og-image.png`
    }
    // Freshness signal — `lastUpdated` is on (config.mts), so this is set
    // whenever git history yields a timestamp for the page (ms epoch).
    if (pageData.lastUpdated) {
      article.dateModified = new Date(pageData.lastUpdated).toISOString()
    }
    graph.push(article)
    const breadcrumb = buildBreadcrumbList(relativePath, currentLang, canonical, fmTitle)
    if (breadcrumb) graph.push(breadcrumb)

    // FAQ routes are leaf pages (`docs/{lang}/env/reference/faq.md` → path
    // `/zh/env/reference/faq`, no trailing slash); a plain `includes('/faq/')`
    // would never match them. `endsWith` covers the leaf route (and a dir-form `/…/faq`);
    // the includes arm keeps any nested `/faq/` section page working.
    if (path.endsWith('/faq') || path.includes('/faq/')) {
      const questions = pageData.headers.filter(
        (h) => (h.level === 2 || h.level === 3) && isQuestionTitle(h.title)
      )
      if (questions.length) {
        graph.push({
          '@type': 'FAQPage',
          mainEntity: questions.map((h) => {
            // First paragraph under the question heading as answer prose;
            // url-only if the source yields no paragraph (never fabricated).
            const text = faqAnswerText(relativePath, h.slug)
            if (!text) {
              // Slug mismatch or no prose paragraph under the heading: say so
              // at build time instead of silently degrading to url-only.
              console.warn(
                `seo: FAQ answer text not found under heading "${h.title}" (${relativePath}) — emitting url-only Answer`
              )
            }
            const acceptedAnswer: Record<string, unknown> = {
              '@type': 'Answer',
              url: `${canonical}#${h.slug}`
            }
            if (text) acceptedAnswer.text = text
            return { '@type': 'Question', name: h.title, acceptedAnswer }
          })
        })
      }
    }
  }

  // SoftwareApplication rides on project overview pages (`/{lang}/{project}`)
  // only — never on language homes or deeper pages.
  const project = projectOverview(path)
  if (project) graph.push(buildSoftwareApplication(project, currentLang, canonical))

  head.push(jsonLd({ '@context': 'https://schema.org', '@graph': graph }))

  return head
}

/**
 * Normalize a sitemap item's URL to a root-relative path (leading "/" added,
 * duplicate leading slashes gone). VitePress 1.6 hands items in as
 * site-relative paths WITHOUT a leading slash (e.g. "en/json/advanced/caching"
 * or "404.html"), and the exact form varies across versions. One helper feeds
 * BOTH the 404 filter and the per-item transform below, so the two never
 * disagree about which shape they are comparing — a future VitePress emitting
 * "/404" or "404.html" is filtered either way.
 */
function normalizeSitemapUrl(url: string | undefined): string {
  return '/' + String(url ?? '').replace(/^\/+/, '')
}

/**
 * Map a sitemap URL back to its source markdown file (`docs/…`, relative to
 * the repo root) or undefined when no source matches. VitePress hands over
 * cleanUrls-style paths, so the trailing `.html` (404 etc.) and `/` are
 * stripped; an empty result is the root home. `docs{p}.md` covers leaf pages,
 * `docs{p}/index.md` covers directory pages and the homes.
 */
function sourceMdPath(path: string): string | undefined {
  let p = path.replace(/\.html$/, '').replace(/\/+$/, '')
  if (!p) p = '/index'
  for (const candidate of [`docs${p}.md`, `docs${p}/index.md`]) {
    if (existsSync(candidate)) return candidate
  }
  return undefined
}

// Sitemap configuration for SEO
export const sitemap = {
  hostname: HOST,
  transformItems(items: SitemapItem[]): SitemapItem[] {
    return items
      .filter((item) => {
        const path = normalizeSitemapUrl(item.url)
        if (path.startsWith('/404')) return false
        // `/zh/` canonicalizes to `/` (isZhHomePath) — listing it as its own
        // <loc> feeds crawlers a known duplicate. Only the PRIMARY language's
        // bare path collapses onto `/`; other homes (`/en/`) are canonical for
        // themselves and stay, and the home-cluster rewrite below still
        // rewrites the survivors' alternates wholesale.
        const trimmed = path.replace(/\.html$/, '').replace(/^\/+|\/+$/g, '')
        return trimmed !== PRIMARY_LANG
      })
      .map((item) => {
        const path = normalizeSitemapUrl(item.url)
        // Advertise the page in dir form (production answers 200 on foo/,
        // 301s foo): site-relative like the VitePress input convention
        // (leading slash stripped), trailing slash, e.g. "en/about/". The
        // sitemap package resolves this against hostname via WHATWG URL —
        // trailing-slash relative forms resolve cleanly, no double slash.
        // The root home keeps '' (resolves to HOST/). `path` itself stays
        // unmodified — sourceMdPath / isHome / LANG_PATH_RE below rely on it.
        item.url = path === '/' ? '' : dirForm(path).slice(1)
        // Last modification straight from git history; stays unset when no
        // source file matches or git data is unavailable (shallow clone / no git).
        const mdPath = sourceMdPath(path)
        const lastmod = mdPath ? gitLastmod(mdPath) : undefined
        if (lastmod) item.lastmod = lastmod
        // Any homepage (root `/` or `/{lang}/`): point hreflang `zh` and
        // `x-default` at the canonical root `/`.
        const trimmed = path.replace(/^\/+|\/+$/g, '')
        const isHome = trimmed === '' || BARE_LANG_RE.test(trimmed)
        if (isHome) {
          item.links = [
            { lang: PRIMARY_LANG, url: `${HOST}/` },
            ...NON_PRIMARY_LANGS.map((l) => ({ lang: l, url: `${HOST}/${l}/` })),
            { lang: 'x-default', url: `${HOST}/` }
          ]
        } else if (item.links) {
          // VitePress auto-generates locale hreflang (e.g. en-US); shorten to en
          item.links = item.links.map((link) => ({
            ...link,
            // Input forms vary across VitePress versions: site-relative
            // ("en/about", "/en/about") or already HOST-absolute. Keep
            // absolute URLs as-is and qualify relative ones explicitly,
            // instead of relying on the sitemap stream's hostname fallback.
            // Then dirForm: links are extension-less page URLs (VitePress
            // builds them from the same cleanUrls paths as item.url), so
            // each must match production's 200 form. The sitemap package
            // re-resolves links against hostname, and an absolute URL is
            // used as-is — the slash survives.
            url:
              link.url == null
                ? link.url
                : dirForm(
                    link.url.startsWith(HOST) ? link.url : `${HOST}/${link.url.replace(/^\/+/, '')}`
                  ),
            lang: LOCALE_TO_SHORT[link.lang] || link.lang
          }))
          // x-default points to the Chinese version (site default is Chinese)
          const urlMatch = LANG_PATH_RE.exec(path)
          if (urlMatch) {
            const subPath = urlMatch[2] || ''
            if (!item.links.some((l) => l.lang === 'x-default')) {
              item.links.push({ lang: 'x-default', url: `${HOST}/zh${dirForm(subPath)}` })
            }
          }
        }
        return item
      })
  }
}

// Static <head> tags (favicons + static OG/Twitter; per-page tags come from transformHead)
export const head: HeadConfig[] = [
  // Favicons
  ['link', { rel: 'icon', href: '/favicon.ico', sizes: 'any' }],
  ['link', { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/favicon-32x32.png' }],
  ['link', { rel: 'icon', type: 'image/png', sizes: '16x16', href: '/favicon-16x16.png' }],
  ['link', { rel: 'apple-touch-icon', sizes: '180x180', href: '/apple-touch-icon.png' }],
  ['link', { rel: 'mask-icon', href: '/logo.svg', color: '#76B900' }],
  ['meta', { name: 'theme-color', content: '#76B900' }],

  // Open Graph (static - per-page og:type/title/description/url/locale
  // generated in transformHead; og:type is per-page: article on content pages)
  ['meta', { property: 'og:site_name', content: 'CyberGo' }],
  ['meta', { property: 'og:image', content: `${HOST}/og-image.png` }],
  ['meta', { property: 'og:image:type', content: 'image/png' }],
  ['meta', { property: 'og:image:width', content: '1200' }],
  ['meta', { property: 'og:image:height', content: '630' }],
  // One static alt for the single site-wide og-image (the CyberGo brand card);
  // kept in English — the asset itself is language-neutral branding.
  [
    'meta',
    {
      property: 'og:image:alt',
      content: 'CyberGo — high-performance Go open-source library documentation'
    }
  ],

  // Twitter Card (static - per-page title/description generated in transformHead)
  ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
  ['meta', { name: 'twitter:site', content: '@CyberGoDev' }],
  ['meta', { name: 'twitter:image', content: `${HOST}/og-image.png` }]
]
