import type { Page } from '@playwright/test'

/** Waits for the app's own page. Until then the served copy is on screen, and it is replaced under whoever is reading it. */
export const appPage = (page: Page) => page.waitForFunction(() =>
  Object.keys(document.querySelector('#root h1') ?? {}).some((key) => key.startsWith('__reactFiber')))
