import { spawnSync } from 'node:child_process'

/**
 * Sitemap `lastmod` source: repo-relative markdown path (e.g.
 * `docs/zh/json/index.md`) → strict ISO 8601 last-modified date, built lazily
 * from ONE `git log` walk over the full history (newest commit first, so a
 * path's first occurrence is its last modification). Git runs with the
 * inherited cwd — repo root, like every other repo-relative path in the build.
 *
 * Never throws: failures degrade to an empty map (no lastmod) instead of
 * failing the build.
 */
let cache: Map<string, string> | undefined

function buildCache(): Map<string, string> {
  const map = new Map<string, string>()
  const probe = spawnSync('git', ['rev-parse', '--is-shallow-repository'], {
    encoding: 'utf8',
    windowsHide: true
  })
  if (probe.error || probe.status !== 0) {
    console.warn('git-mtime: git unavailable — sitemap lastmod omitted')
    return map
  }
  // A shallow clone stamps every file with the HEAD commit — omit rather than
  // advertise wrong dates. CI/deploy checkout with fetch-depth: 0, so this
  // only bites ad-hoc shallow clones.
  if (probe.stdout.trim() === 'true') return map

  // %x00 opens each commit record, %cI is its strict-ISO committer date;
  // the stream is newest-first, so the first line naming a file wins.
  const log = spawnSync('git', ['log', '--name-only', '--pretty=format:%x00%cI'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    windowsHide: true
  })
  if (log.error || log.status !== 0) {
    console.warn('git-mtime: git log failed — sitemap lastmod omitted')
    return map
  }
  let date = ''
  for (const line of log.stdout.split('\n')) {
    if (line.startsWith('\0')) {
      date = line.slice(1).trim()
      continue
    }
    const file = line.trim()
    if (!file || !date || map.has(file)) continue
    map.set(file, date)
  }
  return map
}

/** Strict-ISO last-modified date for a repo-relative md path, or undefined. */
export function gitLastmod(relPath: string): string | undefined {
  cache ??= buildCache()
  return cache.get(relPath)
}
