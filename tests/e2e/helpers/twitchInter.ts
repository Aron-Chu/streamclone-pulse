import fs from 'node:fs'
import { createRequire } from 'node:module'
import type { Page } from '@playwright/test'

const require = createRequire(import.meta.url)
let inter: string | undefined

/**
 * Twitch serves Inter as a webfont, and the panel's shadow root takes it by name. The mock
 * channel names Inter but never loads it, so text is laid out in whatever the machine has:
 * Segoe UI on Windows (narrower) or a wide fallback on CI's Linux (wider). A spec that checks
 * whether words fit loads the real Inter first, so it measures what viewers see.
 */
export async function loadTwitchInter(page: Page): Promise<void> {
  inter ??= fs.readFileSync(require.resolve('@fontsource-variable/inter/files/inter-latin-wght-normal.woff2')).toString('base64')
  await page.addStyleTag({ content: `@font-face { font-family: Inter; font-style: normal; font-weight: 100 900; font-display: block; src: url(data:font/woff2;base64,${inter}) format('woff2'); }` })
  const loaded = await page.evaluate(async () => {
    await Promise.all(['400 13px Inter', '600 12px Inter', '700 15px Inter'].map(font => document.fonts.load(font)))
    // Let the panel lay itself out again in the new font.
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    return [...document.fonts].some(face => face.family.replace(/"/g, '') === 'Inter' && face.status === 'loaded')
  })
  if (!loaded) throw new Error('Inter did not load into the mock Twitch page')
}
