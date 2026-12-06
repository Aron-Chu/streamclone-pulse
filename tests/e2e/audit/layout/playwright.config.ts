import { defineConfig } from '@playwright/test'

// Layout audit (2026-11-26). Local fixtures only; see fixture.ts for the catch-all.
export default defineConfig({
  testDir: '.',
  testMatch: /.*\.layout\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 300_000,
  expect: { timeout: 20_000 },
  reporter: [['list']],
  outputDir: 'results',
  use: { headless: true, actionTimeout: 15_000, navigationTimeout: 30_000 },
})
