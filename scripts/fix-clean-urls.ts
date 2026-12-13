/**
 * fix-clean-urls.ts — post-build step 1: convert flat dist pages to
 * directory-per-page form (`foo.html` → `foo/index.html`), matching the
 * site's cleanUrls. `index.html` / `404.html` stay where they are; a rename
 * is skipped when the target directory already exists (idempotent re-runs).
 *
 * Runs directly after `vitepress build` and BEFORE the redirect generators
 * (generate-project-redirects / generate-moved-redirects), which rely on the
 * directory form for their fileExists guards and output paths.
 */
import { readdir, stat, mkdir, rename } from 'fs/promises'
import { join } from 'path'
import { DIST_DIR } from '../docs/.vitepress/shared'

async function processDir(dir: string): Promise<void> {
  const entries = await readdir(dir)

  for (const entry of entries) {
    const fullPath = join(dir, entry)
    const s = await stat(fullPath)

    if (s.isDirectory()) {
      await processDir(fullPath)
      continue
    }

    if (!entry.endsWith('.html') || entry === 'index.html' || entry === '404.html') {
      continue
    }

    const dirName = entry.slice(0, -5)
    const newDir = join(dir, dirName)

    // Skip if a directory with this name already exists
    try {
      await stat(newDir)
      continue
    } catch {
      // stat failed (any error, not only ENOENT) — no conflict, proceed with the rename
    }

    await mkdir(newDir, { recursive: true })
    await rename(fullPath, join(newDir, 'index.html'))
    console.log(`  ${fullPath} → ${dirName}/index.html`)
  }
}

console.log('Converting flat HTML files to directory structure...')
await processDir(DIST_DIR)
console.log('Done.')
