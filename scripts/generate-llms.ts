/**
 * Generate llms.txt + llms-full*.txt (https://llmstxt.org) so LLM coding
 * assistants can ingest the whole doc set in one fetch.
 *
 * - llms.txt: a compact index — site title + description, then one bullet per
 *   document (title, absolute URL, description), grouped by project. Sections
 *   cover EVERY language in shared.ts LANGS: the primary language keeps the
 *   bare heading (`## JSON`, `## 其他`), other languages append their display
 *   label (`## JSON (English)`). This is the "table of contents" an assistant
 *   reads first to decide what to pull.
 * - llms-full.txt: every primary-language document's markdown body
 *   concatenated, each prefixed with its title + canonical URL, so an
 *   assistant receives the full text without crawling page by page. Each
 *   non-primary language gets the same dump as llms-full-{lang}.txt
 *   (e.g. /llms-full-en.txt), announced in the llms.txt header.
 * - llms-full-{project}.txt (primary language) / llms-full-{project}-{lang}.txt
 *   (other languages, e.g. /llms-full-json-en.txt): the same body format, but
 *   scoped to ONE project per file, so an assistant can pull a single
 *   library's docs; each language section in the index points at its own.
 *
 * Language iteration derives from shared.ts (LANGS / NON_PRIMARY_LANGS +
 * LANGUAGES labels) — adding a language extends the outputs with no edit here.
 * frontmatter parsing goes through the shared `parseMd` (hand-rolled, no YAML
 * dependency; see _lib/parse-md.ts).
 *
 * Run after `vitepress build` (see package.json `build`).
 */
import { readFile, writeFile, mkdir } from 'fs/promises'
import { join, relative } from 'path'
import {
  DIST_DIR,
  HOST,
  LANGS,
  LANGUAGES,
  NON_PRIMARY_LANGS,
  PRIMARY_LANG,
  PROJECTS,
  PROJECT_META,
  type Lang,
  type ProjectName
} from '../docs/.vitepress/shared'
import { collectMd } from './_lib/walk'
import { parseMd } from './_lib/parse-md'

interface Doc {
  title: string
  description: string
  /** Site URL path, e.g. `/zh/json/getting-started/` or `/en/json/`. */
  urlPath: string
  /** Markdown body with the frontmatter stripped. */
  body: string
}

// File path → site URL path for the given language. `index.md` collapses to
// its directory (cleanUrls), so json/index.md → /{lang}/json/ and the language
// home index.md → /{lang}/. Leaf pages get a trailing slash too: dist layout
// is foo/index.html and nginx 301s /foo → /foo/ (the form that answers 200),
// so every advertised URL matches what a fetcher can actually retrieve
// without a redirect hop.
function toUrl(absFile: string, lang: Lang): string {
  let rel = relative(join('docs', lang), absFile).replace(/\\/g, '/').replace(/\.md$/, '')
  if (rel === 'index')
    rel = '' // language home → /{lang}/
  else if (rel.endsWith('/index'))
    rel = rel.slice(0, -'/index'.length) + '/' // dir page → /{lang}/{dir}/
  else rel += '/' // leaf page → /{lang}/{dir}/{page}/ (production 200 form)
  return `/${lang}/${rel}`
}

/** Read one language tree into Docs (title-less fragments are skipped). */
async function collectDocs(lang: Lang): Promise<Doc[]> {
  const docs: Doc[] = []
  for (const f of await collectMd(join('docs', lang))) {
    const { title, description, body } = parseMd(await readFile(f, 'utf8'))
    if (!title) continue // skip title-less fragments
    docs.push({ title, description, urlPath: toUrl(f, lang), body })
  }
  return docs
}

// Section heading in llms.txt: the primary language keeps the bare name,
// other languages append their LANGUAGES display label (examples in header).
function sectionTitle(base: string, lang: Lang): string {
  return lang === PRIMARY_LANG ? base : `${base} (${LANGUAGES[lang].label})`
}

/** One `# title` + canonical URL + body block per doc, `---`-separated — the
 *  body format shared by the site-wide and the per-project dumps. */
function docBlocks(docs: Doc[]): string[] {
  const out: string[] = []
  for (const d of docs) {
    out.push(`# ${d.title}`, '', `Canonical URL: ${HOST}${d.urlPath}`, '', d.body, '', '---', '')
  }
  return out
}

/**
 * Full-text dump of one language tree: title + canonical URL + body per doc.
 *
 * The language home is special-cased: its markdown body is a `<ProjectGrid>`
 * component placeholder plus a `<style>` block — pure noise for a text
 * consumer — so its entry is replaced by a plain-text project list rendered
 * from the same single source the component reads (PROJECT_META). The
 * llms.txt index is unaffected (it uses title/description only, which stay
 * clean).
 */
function buildFull(docs: Doc[], lang: Lang): string {
  const home = docs.find((d) => d.urlPath === `/${lang}/`)
  const rest = docs.filter((d) => d !== home)
  rest.sort((a, b) => a.urlPath.localeCompare(b.urlPath))

  const full: string[] = [
    `# ${home?.title ?? 'CyberGo'}`,
    '',
    // Match the site's canonical policy (seo.ts): the primary language's
    // home is served at BOTH `/` and `/{lang}/`, with `/` canonical — so the
    // primary dump must not advertise the non-canonical `/{lang}/` mirror.
    `Canonical URL: ${lang === PRIMARY_LANG ? `${HOST}/` : `${HOST}/${lang}/`}`,
    ''
  ]
  if (home?.description) full.push(home.description, '')
  for (const p of PROJECTS) {
    full.push(`- ${p.toUpperCase()}: ${PROJECT_META[p].desc[lang]} (${HOST}/${lang}/${p}/)`)
  }
  full.push('', '---', '')
  full.push(...docBlocks(rest))
  return full.join('\n')
}

// Per-project dump file name: bare for the primary language, `-lang` suffixed
// otherwise (keeps llms-full.txt / llms-full-en.txt unambiguous).
function perProjectFileName(p: ProjectName, lang: Lang): string {
  return lang === PRIMARY_LANG ? `llms-full-${p}.txt` : `llms-full-${p}-${lang}.txt`
}

/**
 * Full-text dump for ONE project in one language: header = project title,
 * PROJECT_META description, canonical project URL + GitHub repo, then the
 * project's docs via the shared `docBlocks`. The language home is not part of
 * a project tree, so no home special-casing here (unlike `buildFull`).
 */
function buildProjectFull(group: Doc[], lang: Lang, p: ProjectName): string {
  const meta = PROJECT_META[p]
  const full: string[] = [
    `# ${sectionTitle(p.toUpperCase(), lang)}`,
    '',
    `Canonical URL: ${HOST}/${lang}/${p}/`,
    `GitHub: ${meta.github}`,
    '',
    meta.desc[lang],
    '',
    '---',
    ''
  ]
  full.push(...docBlocks(group))
  return full.join('\n')
}

async function main(): Promise<void> {
  const docsByLang = new Map<Lang, Doc[]>()
  for (const lang of LANGS) docsByLang.set(lang, await collectDocs(lang))

  const url = (d: Doc) => `${HOST}${d.urlPath}`
  const bullet = (d: Doc) => `- [${d.title}](${url(d)})${d.description ? `: ${d.description}` : ''}`

  // ---- llms.txt (index, all languages) ----
  const fullLinks = ['/llms-full.txt', ...NON_PRIMARY_LANGS.map((l) => `/llms-full-${l}.txt`)]
  const index: string[] = [
    '# CyberGo',
    '',
    '> CyberGo — 高性能 Go 开源库文档 / High-Performance Go Open Source Libraries',
    '',
    `本索引遵循 llms.txt 标准，供 LLM 一次性摄取，完整正文见 ${fullLinks.join('、')}；单项目全文按 llms-full-{project}.txt（主语言）与 llms-full-{project}-{lang}.txt（其他语言）命名 / This index follows the llms.txt spec; full text at ${fullLinks.join(' and ')}; per-project dumps are named llms-full-{project}.txt (primary language) and llms-full-{project}-{lang}.txt (other languages).`,
    ''
  ]
  // ---- source repositories, straight from PROJECT_META ----
  index.push('## Source Code / 源码仓库', '')
  for (const p of PROJECTS) {
    index.push(`- [${p.toUpperCase()}](${PROJECT_META[p].github}): ${PROJECT_META[p].desc.zh}`)
  }
  index.push('')
  for (const p of PROJECTS) {
    for (const lang of LANGS) {
      const group = (docsByLang.get(lang) ?? [])
        .filter((d) => d.urlPath.startsWith(`/${lang}/${p}/`))
        .sort((a, b) => a.urlPath.localeCompare(b.urlPath))
      if (!group.length) continue
      index.push(`## ${sectionTitle(p.toUpperCase(), lang)}`, '')
      index.push(`- [${p.toUpperCase()} 全文 / full text](${HOST}/${perProjectFileName(p, lang)})`)
      group.forEach((d) => index.push(bullet(d)))
      index.push('')
    }
  }
  for (const lang of LANGS) {
    const others = (docsByLang.get(lang) ?? [])
      .filter((d) => !PROJECTS.some((p) => d.urlPath.startsWith(`/${lang}/${p}/`)))
      .sort((a, b) => a.urlPath.localeCompare(b.urlPath))
    if (!others.length) continue
    index.push(`## ${sectionTitle('其他', lang)}`, '')
    others.forEach((d) => index.push(bullet(d)))
    index.push('')
  }

  await mkdir(DIST_DIR, { recursive: true })
  await writeFile(join(DIST_DIR, 'llms.txt'), index.join('\n'), 'utf8')
  await writeFile(
    join(DIST_DIR, 'llms-full.txt'),
    buildFull(docsByLang.get(PRIMARY_LANG) ?? [], PRIMARY_LANG),
    'utf8'
  )
  for (const lang of NON_PRIMARY_LANGS) {
    await writeFile(
      join(DIST_DIR, `llms-full-${lang}.txt`),
      buildFull(docsByLang.get(lang) ?? [], lang),
      'utf8'
    )
  }
  // ---- per-project dumps (project × language; empty trees are skipped so
  // the index never points at a header-only file) ----
  let perProjectCount = 0
  for (const p of PROJECTS) {
    for (const lang of LANGS) {
      const group = (docsByLang.get(lang) ?? [])
        .filter((d) => d.urlPath.startsWith(`/${lang}/${p}/`))
        .sort((a, b) => a.urlPath.localeCompare(b.urlPath))
      if (!group.length) continue
      await writeFile(
        join(DIST_DIR, perProjectFileName(p, lang)),
        buildProjectFull(group, lang, p),
        'utf8'
      )
      perProjectCount++
    }
  }
  const totalDocs = [...docsByLang.values()].reduce((n, ds) => n + ds.length, 0)
  console.log(
    `llms: generated llms.txt + ${fullLinks.length} site-wide full-text files + ${perProjectCount} per-project full-text files (${totalDocs} docs across ${LANGS.length} languages)`
  )
}

await main()
