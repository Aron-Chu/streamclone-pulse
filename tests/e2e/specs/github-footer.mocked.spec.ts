import { test, expect } from '../helpers/testFixtures.ts'
import { PULSE_ROOT_ID, waitForPulseRoot } from '../helpers/assertions.ts'
import { openTwitchChannel, openTwitchVod } from '../helpers/mockTwitch.ts'

const repo = 'https://github.com/Aron-Chu/streamclone-pulse'

for (const mode of ['live', 'vod'] as const) {
  test(`GitHub opens from the keyboard and the footer has no Clip action on ${mode}`, async ({ extension, prepare }, info) => {
    const { page, context } = extension
    await prepare({
      scenario: mode === 'live' ? 'live-ready' : 'vod-ready',
      twitchKind: mode,
      storage: { overlayPlacement: 'sidebar', sidebarTab: 'pulse', overlayMode: 'expanded' },
    })
    await context.route(repo, route => route.fulfill({ contentType: 'text/html', body: '<title>Mock repository</title>' }))
    if (mode === 'live') await openTwitchChannel(page)
    else await openTwitchVod(page)
    await waitForPulseRoot(page)
    const root = page.locator(`#${PULSE_ROOT_ID}`)
    const bar = root.locator('.pulse-action-bar')
    const github = bar.getByRole('link', { name: 'GitHub (opens in a new tab)', exact: true })
    await expect(github).toHaveAttribute('href', repo)
    await expect(github).toHaveAttribute('target', '_blank')
    await expect(github).toHaveAttribute('rel', 'noopener noreferrer')
    await expect(bar.getByRole('button', { name: /clip/i })).toHaveCount(0)
    await expect(bar.getByRole('link', { name: 'Join the Discord' })).toBeVisible()
    const arrange = bar.getByRole('button', { name: 'Arrange the panel' })
    if (mode === 'live') {
      await expect(arrange).toBeVisible()
      await expect(root.locator('.pulse-brand-link')).toBeVisible()
      await expect(bar.locator('.pulse-analytics-hub-cta')).toHaveCount(0)
    } else {
      await expect(bar.locator('.pulse-analytics-hub-cta')).toBeVisible()
      await expect(arrange).toHaveCount(0)
      await expect(root.locator('.pulse-brand-link')).toBeVisible()
    }
    for (const width of [340, 306, 218, 272]) {
      await page.evaluate(w => {
        const column = document.querySelector<HTMLElement>('.channel-root__right-column')!
        Object.assign(column.style, { width: w + 'px', minWidth: w + 'px', flex: 'none' })
        const layout = document.querySelector<HTMLElement>('[data-test-selector="chat-room-component-layout"]')
        if (layout) layout.style.minWidth = '0'
      }, width)
      await expect.poll(() => bar.evaluate(el => el.clientWidth)).toBeLessThanOrEqual(width)
      await expect(github).toBeVisible()
      expect(await github.evaluate(el => getComputedStyle(el, '::before').maskImage)).toContain('svg')
      // The buttons pop in when the panel opens, so they are measured once they are still.
      await expect.poll(() => bar.evaluate(el => {
        const box = el.getBoundingClientRect()
        const controls = Array.from(el.querySelectorAll(':scope > a, :scope > button')).map(b => b.getBoundingClientRect())
        return controls.every((r, i) => r.width >= 24 && r.height >= 24 && r.left >= box.left && r.right <= box.right
          && r.top >= box.top && r.bottom <= box.bottom && (!i || r.left >= controls[i - 1].right))
      }), { message: `Footer actions stay visible and separate at ${width}px` }).toBe(true)
      await bar.screenshot({ path: info.outputPath(`github-${mode}-${width}.png`), animations: 'disabled' })
    }
    await bar.getByRole('button', { name: 'Open settings', exact: true }).focus()
    await page.keyboard.press('Tab')
    await expect(github).toBeFocused()
    const opened = context.waitForEvent('page')
    await page.keyboard.press('Enter')
    const destination = await opened
    await expect(destination).toHaveURL(repo)
    await expect(destination).toHaveTitle('Mock repository')
    expect(await destination.evaluate(() => window.opener === null && document.referrer === '')).toBe(true)
    await destination.close()
  })
}
