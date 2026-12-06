import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: '.',
  testMatch: /.*\.rt\.ts/,
  fullyParallel: false,
  workers: 1,
  timeout: 600_000,
  expect: { timeout: 20_000 },
  reporter: [['list']],
  outputDir: 'out-pw',
  use: { headless: true, actionTimeout: 15_000, navigationTimeout: 30_000 },
})
