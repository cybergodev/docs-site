<template>
  <footer class="site-footer" v-if="show">
    <div class="footer-inner">
      <div class="footer-grid">
        <div class="footer-col footer-brand">
          <div class="brand-logo">
            <img src="/logo.svg" alt="CyberGo" class="brand-icon" />
            <span class="brand-name">CyberGo</span>
          </div>
          <p class="brand-desc">{{ t.footerBrandDesc }}</p>
          <div class="social-links">
            <a
              href="https://github.com/cybergodev"
              target="_blank"
              rel="noopener"
              class="social-link"
              aria-label="GitHub"
            >
              <GitHubIcon :size="20" />
            </a>
          </div>
        </div>

        <!-- Community Column -->
        <div class="footer-col">
          <h4 class="col-title">{{ t.footerCommunity }}</h4>
          <ul class="col-links">
            <li>
              <a href="https://github.com/cybergodev" target="_blank" rel="noopener">
                GitHub
                <svg
                  class="external-icon"
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  aria-hidden="true"
                >
                  <path
                    d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6M15 3h6v6M10 14L21 3"
                  />
                </svg>
                <span class="sr-only">{{ t.footerOpensInNewWindow }}</span>
              </a>
            </li>
            <li>
              <a
                href="https://github.com/cybergodev/docs-site/issues/new?template=doc-issue.md"
                target="_blank"
                rel="noopener"
              >
                {{ t.footerReportIssue }}
                <span class="sr-only">{{ t.footerOpensInNewWindow }}</span>
              </a>
            </li>
            <li>
              <a href="https://github.com/cybergodev/docs-site" target="_blank" rel="noopener">
                {{ t.footerEditDocs }}
                <span class="sr-only">{{ t.footerOpensInNewWindow }}</span>
              </a>
            </li>
          </ul>
        </div>

        <!-- About Column -->
        <div class="footer-col">
          <h4 class="col-title">{{ t.navAbout }}</h4>
          <ul class="col-links">
            <li>
              <a :href="`/${lang}/about`">{{ t.footerAboutSite }}</a>
            </li>
            <li>
              <a href="https://opensource.org/licenses/MIT" target="_blank" rel="noopener">
                MIT {{ t.footerLicenseWord }}
                <span class="sr-only">{{ t.footerOpensInNewWindow }}</span>
              </a>
            </li>
          </ul>
        </div>
      </div>

      <div class="footer-bottom">
        <span>{{ t.footerCopyright }}</span>
      </div>
    </div>
  </footer>
</template>

<script setup lang="ts">
  import { computed } from 'vue'
  import { useData } from 'vitepress'
  import GitHubIcon from './GitHubIcon.vue'
  import { useUiLabels, useCurrentLang } from '../composables/useUiLabels'

  const { frontmatter } = useData()
  const t = useUiLabels()
  const lang = useCurrentLang()

  // Show the footer only on the home page and on custom (sidebar-less) pages.
  // Derived straight from the reactive frontmatter so it tracks navigation
  // automatically — no imperative onMounted toggle and no route `watch` to set
  // up/clean up. It is also hydration-safe: `frontmatter` is identical on server
  // and client, so the computed resolves the same way in both passes.
  const show = computed(() => {
    const layout = frontmatter.value.layout
    return layout === 'home' || layout === 'page'
  })
</script>
