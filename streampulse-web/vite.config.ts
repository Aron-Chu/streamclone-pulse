import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { sentryVitePlugin } from '@sentry/vite-plugin'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { rewriteReactRouterLocalhostPlugin } from './src/plugins/rewriteReactRouterLocalhost'
import { assertBuildOnlyAuditRuntimeBoundary } from '../scripts/ci-portal-npm-audit-disposition.mjs'
import { sentrySourceMapGatePlugin } from './scripts/check-sentry-debug-ids.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
/** Repository root (parent of streampulse-web/), where the shared packages live. */
const pulseRoot = resolve(__dirname, '..')
const pulseRootId = pulseRoot.replace(/\\/g, '/').toLowerCase()

/**
 * Module id with the folders above it removed, so chunk rules never match a folder name.
 * Packages keep only their path from node_modules/ on, which also covers node_modules
 * linked in from another checkout.
 */
function repoRelativeId(id: string): string {
  const norm = id.replace(/\\/g, '/')
  const packageAt = norm.lastIndexOf('/node_modules/')
  if (packageAt >= 0) return norm.slice(packageAt)
  return norm.toLowerCase().startsWith(pulseRootId) ? norm.slice(pulseRootId.length) : norm
}

/** Guard the actual emitted import graph, not chunk names or total build size. */
function publicEntryBoundaryPlugin(): Plugin {
  return {
    name: 'streampulse-public-entry-boundary',
    apply: 'build',
    generateBundle(_options, bundle) {
      // Build tooling (Vite, Vitest, the Tailwind 3 glob chain) must never reach a browser chunk.
      // Cover every emitted chunk, including lazy routes, before publication.
      assertBuildOnlyAuditRuntimeBoundary(bundle)
      const visited = new Set<string>()
      const forbidden = new Set<string>()
      const reviewedStatsInEntry = new Set<string>()
      const visit = (fileName: string, into = visited) => {
        if (into.has(fileName)) return
        into.add(fileName)
        const chunk = bundle[fileName]
        if (!chunk || chunk.type !== 'chunk') return
        for (const id of Object.keys(chunk.modules)) {
          const norm = id.replaceAll('\\', '/')
          if (/\/packages\/(?:analytics-console|pulse-charts)\//.test(norm)) forbidden.add(id)
          if (/\/src\/generated\/reviewed-channel-stats(?:\/|\.json$)/.test(norm)) reviewedStatsInEntry.add(id)
        }
        for (const dependency of chunk.imports) visit(dependency, into)
      }
      for (const chunk of Object.values(bundle)) if (chunk.type === 'chunk' && chunk.isEntry) visit(chunk.fileName)
      // The help and legal pages load on demand; their chunks stay free of analytics UI too.
      const publicPages = new Set<string>()
      // The homepage loads its background separately. Audit its imports too,
      // without allowing that extra code on other public routes.
      const landingBackdrop = new Set<string>()
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk' || !chunk.isDynamicEntry) continue
        const source = (chunk.facadeModuleId ?? '').replaceAll('\\', '/')
        if (/\/src\/routes\/public\/[^/]+\.tsx$/.test(source)) visit(chunk.fileName, publicPages)
        if (source.endsWith('/src/ui/components/landing/heroBackdrop/engine.ts')) visit(chunk.fileName, landingBackdrop)
      }
      // A static import can eliminate the dynamic entry entirely. Check the
      // emitted modules before removing shared dependencies from the budget.
      for (const name of new Set([...visited, ...publicPages])) {
        const chunk = bundle[name]
        if (chunk?.type === 'chunk' && Object.keys(chunk.modules).some(id =>
          id.replaceAll('\\', '/').endsWith('/src/ui/components/landing/heroBackdrop/engine.ts'))) {
          this.error(`Homepage backdrop engine in shared public JavaScript: ${name}`)
        }
      }
      if (forbidden.size) this.error(`Public entry or page imports analytics UI:\n${[...forbidden].join('\n')}`)
      if (reviewedStatsInEntry.size) this.error(`Public entry or page eagerly imports reviewed-channel-stats:\n${[...reviewedStatsInEntry].join('\n')}`)
      const staticJs = [...visited].filter(name => name.endsWith('.js')).sort()
      const entryJavaScriptBytes = staticJs.reduce((sum, name) => {
        const chunk = bundle[name]
        return sum + (chunk && chunk.type === 'chunk' ? Buffer.byteLength(chunk.code, 'utf8') : 0)
      }, 0)
      const entryJavaScriptGzipBytes = staticJs.reduce((sum, name) => {
        const chunk = bundle[name]
        return sum + (chunk && chunk.type === 'chunk' ? gzipSync(Buffer.from(chunk.code, 'utf8'), { level: 9 }).length : 0)
      }, 0)
      this.emitFile({ type: 'asset', fileName: 'public-entry-budget.json', source: JSON.stringify({
        staticJavaScript: staticJs,
        publicPageJavaScript: [...publicPages].filter(name => name.endsWith('.js') && !visited.has(name)).sort(),
        landingBackdropJavaScript: [...landingBackdrop].filter(name => name.endsWith('.js') && !visited.has(name) && !publicPages.has(name)).sort(),
        analyticsUiModules: [...forbidden],
        reviewedChannelStatsInEntry: [...reviewedStatsInEntry],
        entryJavaScriptBytes,
        entryJavaScriptGzipBytes,
      }, null, 2) })
    },
  }
}

function devConnectSrcPlugin(): Plugin {
  const devHosts = [
    'http://localhost:8081',
    'http://127.0.0.1:8081',
  ]
  // The dev discovery fixture shim (scripts/dev-discovery-fixture.mjs) stands in
  // for the hosted stored-discovery endpoints while they answer 503. It must be
  // reachable by `connect-src` or the portal's own CSP blocks the fetch before
  // the backend override is ever consulted. Kept out of `img-src`: the shim
  // serves JSON only. `apply: 'serve'` means none of this reaches a build.
  const fixturePort = Number(process.env.SP_FIXTURE_PORT || 8099)
  const fixtureHosts = Number.isFinite(fixturePort) && fixturePort > 0
    ? [`http://localhost:${fixturePort}`, `http://127.0.0.1:${fixturePort}`]
    : []
  let devConnect = [...devHosts, ...fixtureHosts].join(' ')
  const devImg = devHosts.join(' ')
  return {
    name: 'streampulse-dev-connect-src',
    apply: 'serve',
    // scripts/dev-fake-twitch.mjs stands in for id.twitch.tv and api.twitch.tv
    // when VITE_DEV_FAKE_TWITCH names it (src/lib/twitchFollows.ts). Read from
    // the resolved env, which has the .env files' VITE_ values as the page does.
    configResolved(config) {
      try {
        const fake = new URL(String(config.env.VITE_DEV_FAKE_TWITCH ?? ''))
        if (fake.protocol === 'http:' && (fake.hostname === 'localhost' || fake.hostname === '127.0.0.1')) devConnect += ` ${fake.origin}`
      } catch {
        // unset: Twitch itself
      }
    },
    transformIndexHtml(html) {
      return html
        .replace(
          "connect-src 'self' https://api.streampulse.stream https://o4511718232686592.ingest.us.sentry.io",
          `connect-src 'self' https://api.streampulse.stream https://o4511718232686592.ingest.us.sentry.io ${devConnect}`,
        )
        .replace("img-src 'self' https: data:", `img-src 'self' https: data: ${devImg}`)
    },
  }
}

const sentryAuth = process.env.SENTRY_AUTH_TOKEN?.trim()
const sentryOrg = process.env.SENTRY_ORG?.trim() || 'streampulse'
const sentryProject = process.env.SENTRY_PROJECT?.trim() || 'streampulse-portal'
const sentryRelease = process.env.SENTRY_RELEASE?.trim()
const viteSentryDsn = process.env.VITE_SENTRY_DSN?.trim()

const plugins = [
  react(),
  rewriteReactRouterLocalhostPlugin(),
  devConnectSrcPlugin(),
  publicEntryBoundaryPlugin(),
]

// Sentry Vite plugin must be last. Upload only when production DSN + auth + release are set.
const uploadSourceMaps = Boolean(viteSentryDsn && sentryAuth && sentryRelease)
if (uploadSourceMaps) {
  plugins.push(
    // Checks the in-memory bundle, before the Sentry plugin deletes the maps.
    sentrySourceMapGatePlugin(),
    sentryVitePlugin({
      org: sentryOrg,
      project: sentryProject,
      authToken: sentryAuth,
      release: {
        name: sentryRelease,
      },
      sourcemaps: {
        filesToDeleteAfterUpload: ['./dist/**/*.map'],
      },
    }),
  )
}

export default defineConfig({
  plugins,
  server: {
    proxy: {
      '/v1': {
        target: 'http://localhost:8081',
        changeOrigin: false,
      },
    },
  },
  optimizeDeps: {
    // Linked local packages are aliased to source — prebundling freezes a stale
    // snapshot and silently drops props like highlightedGameSegmentKey after edits.
    exclude: [
      '@streampulse/pulse-charts',
      '@streampulse/pulse-core',
      '@streampulse/analytics-console',
    ],
  },
  resolve: {
    dedupe: ['react', 'react-dom', 'react-router', 'react-router-dom', '@tanstack/react-query'],
    alias: {
      '@': resolve(__dirname, 'src'),
      // In-repo RPR-6 packages (src for Vite HMR; typecheck consumes dist via package exports)
      '@streampulse/analytics-console/analytics-chart-motion.css': resolve(
        pulseRoot,
        'packages/analytics-console/analytics-chart-motion.css',
      ),
      '@streampulse/analytics-console/session-signal-tape.css': resolve(
        pulseRoot,
        'packages/analytics-console/session-signal-tape.css',
      ),
      '@streampulse/pulse-charts/pulse-chart-motion.css': resolve(
        pulseRoot,
        'packages/pulse-charts/pulse-chart-motion.css',
      ),
      // Shared chart navigator (hub + channel chart) without the console entry.
      '@streampulse/analytics-console/chart-navigator': resolve(
        pulseRoot,
        'packages/analytics-console/src/chart-navigator.ts',
      ),
      // A moment's preview picture (match, reads, labels) for the public Moment pages, without the console entry.
      '@streampulse/analytics-console/moment-previews': resolve(
        pulseRoot,
        'packages/analytics-console/src/moment-previews.ts',
      ),
      '@streampulse/analytics-console': resolve(pulseRoot, 'packages/analytics-console/src/index.tsx'),
      // Activity bar pyramid (hub chat bars) without the whole chart package.
      '@streampulse/pulse-charts/barPyramid': resolve(pulseRoot, 'packages/pulse-charts/src/barPyramid.ts'),
      // Analytics timeline chart core and perf marks; before the bare alias (Vite prefix-matches).
      '@streampulse/pulse-charts/spchart': resolve(pulseRoot, 'packages/pulse-charts/src/spchart.ts'),
      '@streampulse/pulse-charts/perfMarks': resolve(pulseRoot, 'packages/pulse-charts/src/perfMarks.ts'),
      '@streampulse/pulse-charts': resolve(pulseRoot, 'packages/pulse-charts/src/index.ts'),
      '@streampulse/pulse-core': resolve(pulseRoot, 'packages/pulse-core/src/index.ts'),
      react: resolve(__dirname, 'node_modules/react'),
      'react-dom': resolve(__dirname, 'node_modules/react-dom'),
      'react-router-dom': resolve(__dirname, 'node_modules/react-router-dom'),
      '@tanstack/react-query': resolve(__dirname, 'node_modules/@tanstack/react-query'),
    },
  },
  build: {
    outDir: 'dist',
    manifest: true,
    sourcemap: uploadSourceMaps ? 'hidden' : false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          // Match inside the checkout only: a checkout folder such as
          // "analytics-d3-20261013" must not send every module to vendor-charts.
          const rel = repoRelativeId(id)
          // Group modules already loaded at startup so tiny shared files don't each
          // carry a separate production release marker and debug ID.
          if (/^\/streampulse-web\/src\/lib\/(channelRoute|routeScroll|portalTimeouts|twitchSignInFlag|pageMetadata|apiClient|auth|accountRestore)\.ts$/.test(rel)) return 'portal-core'
          // These two header dependencies are static on every route, like the shared icons below.
          if (/^\/streampulse-web\/src\/(lib\/siteChrome\.ts|ui\/components\/BrandMark\.tsx)$/.test(rel)) return 'react-core'
          if (/^\/node_modules\/(react|react-dom|scheduler)\//.test(rel)
            || /^\/node_modules\/lucide-react\/dist\/esm\/(createLucideIcon|icons\/(check|x|arrow-right|chevron-down))\.mjs$/.test(rel)) return 'react-core'
          if (!rel.includes('node_modules') && !rel.includes('packages/')) return
          // Let the bundler split analytics at the route boundary. Assigning all
          // console modules to one manual chunk pulled lazy UI into public entry.
          if (rel.includes('recharts') || rel.includes('d3-')) return 'vendor-charts'
        },
      },
    },
  },
})
