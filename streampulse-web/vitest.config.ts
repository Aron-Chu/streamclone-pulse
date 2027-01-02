import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const pulseRoot = resolve(__dirname, '..')

const analyticsConsoleRoot = resolve(pulseRoot, 'packages/analytics-console')
const pulseChartsRoot = resolve(pulseRoot, 'packages/pulse-charts')
const pulseCoreRoot = resolve(pulseRoot, 'packages/pulse-core')

export default defineConfig({
  plugins: [react()],
  esbuild: {
    jsx: 'automatic',
  },
  resolve: {
    dedupe: ['react', 'react-dom', 'react-router', 'react-router-dom', '@tanstack/react-query'],
    alias: [
      { find: '@', replacement: resolve(__dirname, 'src') },
      {
        find: '@streampulse/analytics-console/analytics-chart-motion.css',
        replacement: resolve(analyticsConsoleRoot, 'analytics-chart-motion.css'),
      },
      {
        find: '@streampulse/analytics-console/session-signal-tape.css',
        replacement: resolve(analyticsConsoleRoot, 'session-signal-tape.css'),
      },
      {
        find: '@streampulse/pulse-charts/pulse-chart-motion.css',
        replacement: resolve(pulseChartsRoot, 'pulse-chart-motion.css'),
      },
      {
        find: /^@streampulse\/analytics-console\/(.*)$/,
        replacement: `${resolve(analyticsConsoleRoot, 'src')}/$1`,
      },
      {
        find: '@streampulse/analytics-console',
        replacement: resolve(analyticsConsoleRoot, 'src/index.tsx'),
      },
      {
        find: /^@streampulse\/pulse-charts\/(.*)$/,
        replacement: `${resolve(pulseChartsRoot, 'src')}/$1`,
      },
      {
        find: '@streampulse/pulse-charts',
        replacement: resolve(pulseChartsRoot, 'src/index.ts'),
      },
      { find: '@streampulse/pulse-core', replacement: resolve(pulseCoreRoot, 'src/index.ts') },
      { find: 'react', replacement: resolve(__dirname, 'node_modules/react') },
      { find: 'react-dom', replacement: resolve(__dirname, 'node_modules/react-dom') },
      { find: 'react-router-dom', replacement: resolve(__dirname, 'node_modules/react-router-dom') },
      { find: '@tanstack/react-query', replacement: resolve(__dirname, 'node_modules/@tanstack/react-query') },
    ],
  },
  test: {
    environment: 'jsdom',
    globals: true,
    hookTimeout: 30_000,
    testTimeout: 120_000,
    setupFiles: ['./tests/setup.ts'],
    exclude: [
      'scripts/recap-pilot.test.mjs',
      'scripts/usual-pages.test.mjs',
      'scripts/data-pages.test.mjs',
      'scripts/check-data-snapshot.test.mjs',
      'scripts/audit-ai-crawl.test.mjs',
      'scripts/account-routing.test.mjs',
      'scripts/account-redirects.test.mjs',
      'scripts/account-proxy-worker.test.mjs',
      'scripts/check-edge-freeze.test.mjs',
      'scripts/destination-pages-smoke.test.mjs',
      'scripts/search-schedule.test.mjs',
      'scripts/check-switch-routes.test.mjs',
      'scripts/emotes-page-build.test.mjs',
      'scripts/kick-pages-build.test.mjs',
      'scripts/sitemap-lastmod.test.mjs',
      'scripts/check-sentry-debug-ids.test.mjs',
      'tests/e2e/**',
      'node_modules/**',
    ],
    server: {
      deps: {
        inline: [analyticsConsoleRoot, pulseChartsRoot, pulseCoreRoot],
      },
    },
  },
})
