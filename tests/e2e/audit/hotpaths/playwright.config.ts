import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: '.',
  testMatch: /.*\.hp\.ts/,
  fullyParallel: false,
  workers: 1,
  timeout: 300_000,
  reporter: [['list']],
  outputDir: 'out-pw',
  use: { headless: true },
})
