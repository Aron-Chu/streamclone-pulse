import { expect, test, type Page, type Route } from './helpers/portalMockedTest'
import { appPage } from './helpers/appPage'

/**
 * The private feedback form on /help (old /feedback and /support links open
 * it) in a real browser. The form, the Turnstile widget and
 * the Discord links only render on a build given the activation inputs
 * (VITE_TURNSTILE_SITE_KEY, VITE_PUBLIC_DISCORD_INVITE_URL). CI builds set
 * neither, so the "configured build" cases skip there; run them against a
 * preview of a configured build with PLAYWRIGHT_BASE_URL.
 */

/**
 * Stands in for Cloudflare's api.js. Like the real widget it honours `size`
 * (compact 150px wide, normal 300px, flexible fills its host with a 300px
 * floor). By default it takes the worst case and asks the reader to interact,
 * so the widget is visible; with `window.__turnstilePasses` set it passes
 * invisibly, as interaction-only does for most readers. Every render and
 * reset issues a fresh token, unless `window.__turnstileErrors` still holds a
 * Cloudflare client error code: then that render or reset reports the next
 * code through error-callback instead.
 */
const TURNSTILE_STUB = `
(() => {
  let issued = 0
  const widgets = {}
  const settle = (opts) => setTimeout(() => {
    const code = (window.__turnstileErrors || []).shift()
    if (code) opts['error-callback'] && opts['error-callback'](code)
    else { window.__turnstileIssued = ++issued; opts.callback('stub-token-' + issued) }
  }, 0)
  window.__turnstileRenders = []
  window.turnstile = {
    render(el, opts) {
      const id = 'stub-' + (Object.keys(widgets).length + 1)
      widgets[id] = opts
      window.__turnstileRenders.push({ size: opts.size, appearance: opts.appearance })
      const box = document.createElement('div')
      box.dataset.turnstileStub = opts.size || 'normal'
      box.style.height = opts.size === 'compact' ? '140px' : '65px'
      if (opts.size === 'flexible') { box.style.width = '100%'; box.style.minWidth = '300px' }
      else box.style.width = opts.size === 'compact' ? '150px' : '300px'
      box.style.background = '#333'
      if (window.__turnstilePasses) box.style.display = 'none'
      el.appendChild(box)
      if (!window.__turnstilePasses && opts['before-interactive-callback']) opts['before-interactive-callback']()
      settle(opts)
      return id
    },
    reset(id) { const opts = widgets[id]; if (opts) settle(opts) },
    remove(id) { delete widgets[id] },
  }
})()
`

type CaseReply = { status: number; body: unknown; delayMs?: number }

/**
 * Mocks the network: the support case endpoint answers from `replies`, other
 * API calls 503. While `challenge.blocked` is true, Cloudflare's script is
 * refused the way a content blocker refuses it.
 */
async function mockNetwork(page: Page, baseURL: string | undefined, replies: CaseReply[] = [], challenge: { blocked: boolean } = { blocked: false }) {
  const origin = new URL(baseURL ?? 'http://127.0.0.1:4173').origin
  const queue = [...replies]
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.origin === 'https://challenges.cloudflare.com') {
      if (challenge.blocked) return route.abort('blockedbyclient')
      return route.fulfill({ status: 200, contentType: 'application/javascript', body: TURNSTILE_STUB })
    }
    if (url.pathname === '/v1/portal/support/cases' && route.request().method() === 'POST') {
      const reply = queue.shift() ?? { status: 500, body: { error: 'unexpected' } }
      if (reply.delayMs) await new Promise(resolve => setTimeout(resolve, reply.delayMs))
      return route.fulfill({ status: reply.status, contentType: 'application/json', body: JSON.stringify(reply.body) })
    }
    if (url.pathname.startsWith('/v1/')) {
      return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'unavailable' }) })
    }
    if (url.origin === origin) return route.continue()
    return route.abort('blockedbyclient')
  })
}

/** The working form: the served page shows a switched-off copy of it until its code runs. */
const readyForm = (page: Page) => page.locator('[data-testid="support-form"]:not(.feedback-form--shell)')

/** Opens /help; skips the test when the build has no Turnstile site key (no form). */
async function openConfiguredFeedback(page: Page) {
  await page.goto('/help')
  const form = readyForm(page)
  const off = page.getByTestId('support-form-unavailable')
  await expect(form.or(off)).toBeVisible()
  test.skip(await off.isVisible(), 'build has no VITE_TURNSTILE_SITE_KEY, so /help shows no form')
  // The bot check loads when the form comes near the viewport (or a field is used).
  await form.scrollIntoViewIfNeeded()
  await expect.poll(() => page.evaluate(() => (window as { __turnstileRenders?: unknown[] }).__turnstileRenders?.length ?? 0)).toBe(1)
}

/** The card's height and where the content after it starts, once fonts are in. */
async function cardLayout(page: Page) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  return page.locator('#feedback').evaluate((card) => ({
    card: Math.round(card.getBoundingClientRect().height),
    // The card ends the page, so the footer is what comes after it.
    next: Math.round(document.querySelector('footer.app-footer')!.getBoundingClientRect().top + scrollY),
  }))
}

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth }))

test.describe('any build', () => {
  for (const [path, title] of [['/help', 'Help'], ['/feedback', 'Help'], ['/support', 'Help']] as const) {
    test(`the page h1 comes before every other heading on ${path}`, async ({ page, baseURL }) => {
      await mockNetwork(page, baseURL)
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
      await appPage(page)
      const tags = await page.locator('main h1, main h2, main h3, main h4, main h5, main h6').evaluateAll(hs => hs.map(h => h.tagName))
      expect(tags[0]).toBe('H1')
      expect(tags.filter(tag => tag === 'H1')).toHaveLength(1)
    })
  }

  test('an old /support#send-feedback link lands on the feedback form on Help', async ({ page, baseURL }) => {
    await mockNetwork(page, baseURL)
    await page.goto('/support#send-feedback')
    await expect(page).toHaveURL(/\/help#feedback$/)
    const card = page.locator('#feedback')
    await expect(card).toHaveAttribute('data-testid', 'help-feedback')
    await expect(card).toBeInViewport()
    // A build without the Turnstile site key (CI) cannot take private
    // messages, so the card lists where to ask instead of promising them.
    await expect(page.getByTestId('help-feedback-sub')).toHaveText(/Report a problem or share an idea\.|Post in public, or email the team\./)
    const form = readyForm(page)
    await expect(form.or(page.getByTestId('support-form-unavailable'))).toBeVisible()
    if (await form.isVisible()) {
      await expect(page.getByTestId('feedback-private-note')).toHaveText('Private. Only the StreamPulse team reads it; nothing here is posted publicly.')
    } else {
      await expect(page.getByTestId('feedback-private-note')).toHaveCount(0)
    }
  })

  test('without a working form, Help offers only alternatives labelled public', async ({ page, baseURL }) => {
    // Every case POST answers 503 disabled, so a configured build ends up here too.
    await page.addInitScript(() => { (window as { __turnstilePasses?: boolean }).__turnstilePasses = true })
    await mockNetwork(page, baseURL, [{ status: 503, body: { error: 'disabled' } }])
    await page.goto('/help')
    const form = readyForm(page)
    const off = page.getByTestId('support-form-unavailable')
    await expect(form.or(off)).toBeVisible()
    if (await form.isVisible()) {
      await form.scrollIntoViewIfNeeded()
      await expect.poll(() => page.evaluate(() => (window as { __turnstileRenders?: unknown[] }).__turnstileRenders?.length ?? 0)).toBe(1)
      await page.getByLabel('Your message').fill('Is this on?')
      await page.getByLabel('I consent to submitting this text to StreamPulse support.').check()
      await form.locator('button[type="submit"]').click()
      await expect(off).toBeVisible()
      await expect(off.getByRole('textbox')).toHaveValue('Is this on?')
    }
    const alternatives = off.getByTestId('feedback-public-alternatives')
    // Public posts and the private email are told apart in words.
    await expect(alternatives).toContainText(/Anyone can read (these|.*GitHub posts)/)
    // No private-delivery promise over the unavailable panel, and Discord once: Ask us drops its own list.
    await expect(page.getByTestId('feedback-private-note')).toHaveCount(0)
    await expect(page.getByTestId('help-ask-public')).toHaveCount(0)
    await expect(page.getByTestId('feedback-public-alternatives')).toHaveCount(1)
    await expect(page.getByTestId('support-form-success')).toHaveCount(0)
    // The site-wide public reset used to strip these borders, so the buttons read as loose text.
    const buttons = off.locator('.sc-btn--outline')
    expect(await buttons.count()).toBeGreaterThan(0)
    for (const button of await buttons.all()) {
      expect(await button.evaluate(el => [getComputedStyle(el).borderTopWidth, getComputedStyle(el).borderTopStyle])).toEqual(['1px', 'solid'])
    }
  })

  test('without a private form, Help lists where to ask without reading like an outage', async ({ page, baseURL }) => {
    await mockNetwork(page, baseURL)
    await page.goto('/help')
    const form = readyForm(page)
    const off = page.getByTestId('support-form-unavailable')
    await expect(form.or(off)).toBeVisible()
    test.skip(await form.isVisible(), 'build has VITE_TURNSTILE_SITE_KEY, so the private form is open')
    await expect(page.getByTestId('help-feedback-sub')).toHaveText('Post in public, or email the team.')
    await expect(page.getByTestId('help-ask-intro')).toHaveText(/^Ask in public on (GitHub\. The link is|Discord or GitHub\. The links are) below\.$/)
    // One message, under the card's title: the card only lists the public places to ask.
    await expect(off).not.toContainText(/unavailable|try again later/i)
    await expect(off.getByRole('button', { name: 'Copy safe diagnostics' })).toHaveCount(0)
    await expect(off.getByTestId('feedback-public-alternatives')).toContainText('Email is private, for privacy, legal, billing and refund questions.')
    await expect(off.getByRole('link', { name: 'Email privacy@streampulse.stream' })).toHaveAttribute('href', 'mailto:privacy@streampulse.stream')
    for (const button of await off.locator('.sc-btn--outline:not([href^="mailto:"])').all()) {
      expect(await button.evaluate(el => getComputedStyle(el).borderTopWidth)).toBe('1px')
      // Every public button opens a new tab and shows the same outward arrow.
      await expect(button.locator('svg.lucide-arrow-up-right')).toHaveCount(1)
    }
  })
})

test.describe('configured build', () => {
  for (const width of [320, 360, 390, 768, 1440]) {
    test(`the challenge fits a ${width}px viewport without horizontal scroll`, async ({ page, baseURL }) => {
      await page.setViewportSize({ width, height: 800 })
      await mockNetwork(page, baseURL)
      await openConfiguredFeedback(page)
      await expect(page.locator('[data-turnstile-stub]')).toBeVisible()
      const { scrollWidth, innerWidth } = await noHorizontalScroll(page)
      expect(scrollWidth).toBeLessThanOrEqual(innerWidth)
      const card = await page.locator('.feedback-card').boundingBox()
      expect(card!.x).toBeGreaterThanOrEqual(0)
      expect(card!.x + card!.width).toBeLessThanOrEqual(width)
      const [render] = await page.evaluate(() => (window as unknown as { __turnstileRenders: { size: string; appearance: string }[] }).__turnstileRenders)
      // Invisible unless Cloudflare needs the reader ("Turnstile runs invisibly").
      expect(render!.appearance).toBe('interaction-only')
      // The 300px widgets do not fit the ~261px a 320px phone leaves in the card.
      const hostWidth = await page.getByTestId('support-turnstile').evaluate(element => element.clientWidth)
      expect(render!.size).toBe(hostWidth < 300 ? 'compact' : 'flexible')
      if (width === 320) expect(render!.size).toBe('compact')
    })
  }

  for (const width of [390, 1440]) {
    test(`the prerendered card already takes the live form's space at ${width}px`, async ({ page, baseURL }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.addInitScript(() => { (window as { __turnstilePasses?: boolean }).__turnstilePasses = true })
      await mockNetwork(page, baseURL)
      // The page as prerendered, before the app runs: scripting stays on, but
      // no script loads, so the prerendered markup is what lays out.
      const noScripts = (route: Route) => (route.request().resourceType() === 'script' ? route.abort() : route.fallback())
      await page.route('**/*', noScripts)
      await page.goto('/help')
      // Without a site key the card prerenders the unavailable panel instead.
      test.skip(await page.getByTestId('support-form-unavailable').isVisible(), 'build has no VITE_TURNSTILE_SITE_KEY, so /help prerenders no form')
      const prerendered = await cardLayout(page)
      await expect(page.locator('.feedback-form--shell')).toBeVisible()

      await page.unroute('**/*', noScripts)
      await page.goto('/help')
      await expect(page.locator('.feedback-form')).not.toHaveClass(/feedback-form--shell/)
      await page.locator('.feedback-form').scrollIntoViewIfNeeded()
      await expect.poll(() => page.evaluate(() => (window as { __turnstileRenders?: unknown[] }).__turnstileRenders?.length ?? 0)).toBe(1)
      await expect(page.getByLabel('Your message')).toBeEnabled()
      const live = await cardLayout(page)
      // Nothing below the card moves when the live form replaces the shell.
      expect(Math.abs(live.card - prerendered.card)).toBeLessThanOrEqual(1)
      expect(Math.abs(live.next - prerendered.next)).toBeLessThanOrEqual(1)
    })
  }

  test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false })

    test('shows the unavailable panel instead of the disabled shell', async ({ page }) => {
      await page.goto('/help')
      test.skip(await page.locator('.feedback-form--shell').count() === 0, 'build has no VITE_TURNSTILE_SITE_KEY, so /help prerenders no form')
      await expect(page.locator('.feedback-form--shell')).toBeHidden()
      const off = page.getByTestId('support-form-unavailable')
      await expect(off).toBeVisible()
      await expect(off.getByRole('link', { name: 'Open a public issue on GitHub (opens in a new tab)' })).toBeVisible()
      await expect(off.getByTestId('feedback-public-alternatives')).toContainText('Public alternatives. Anyone can read these')
    })
  })

  test('the chosen feedback type stays visible in forced colours', async ({ page, baseURL }) => {
    await page.setViewportSize({ width: 390, height: 900 })
    await page.emulateMedia({ forcedColors: 'active' })
    await mockNetwork(page, baseURL)
    await openConfiguredFeedback(page)
    const radios = page.locator('.feedback-choice input[type="radio"]')
    await expect(radios).toHaveCount(2)
    // The system radio is drawn, so the checked one is shown without colour.
    for (const radio of await radios.all()) {
      await expect(radio).toBeVisible()
      expect(await radio.evaluate(element => getComputedStyle(element).opacity)).toBe('1')
    }
    await expect(radios.nth(0)).toBeChecked()
    await page.getByText('I have an idea').click()
    await expect(radios.nth(1)).toBeChecked()
    const outline = (index: number) => page.locator('.feedback-choice__opt').nth(index).evaluate(element => getComputedStyle(element).outlineStyle)
    expect(await outline(1)).toBe('solid')
    expect(await outline(0)).toBe('none')
    await page.emulateMedia({ forcedColors: 'none' })
    expect(await radios.nth(0).evaluate(element => getComputedStyle(element).opacity)).toBe('0')
  })

  // The longest names the bar carries are the English and the Portuguese ones.
  const HEADER_PAGES = [
    { path: '/', name: 'landing header', links: ['Hub', 'Emotes', 'Moments', 'Help'] },
    { path: '/pt-br', name: 'Portuguese landing header', links: ['Hub', 'Emotes', 'Momentos', 'Ajuda'] },
  ]
  for (const header of HEADER_PAGES) test(`${header.name} keeps one row with the page links beside the search and buttons from the Menu breakpoint up`, async ({ page, baseURL }) => {
    test.setTimeout(120_000)
    await page.setViewportSize({ width: 1100, height: 800 })
    await mockNetwork(page, baseURL)
    await page.goto(header.path)
    await expect(page.locator('.site-header')).toBeVisible()
    test.skip(await page.locator('.site-header .site-header__discord').count() === 0, 'build has no VITE_PUBLIC_DISCORD_INVITE_URL, so the header has no Discord button')
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    // Emotes is there only in a build with its page on (VITE_PUBLIC_EMOTES_PAGE).
    const emotesPage = ['on', '1'].includes(process.env.VITE_PUBLIC_EMOTES_PAGE ?? '')
    const expected = header.links.filter(link => link !== 'Emotes' || emotesPage)
    await expect(page.locator('.site-header .site-header__links a')).toHaveText(expected)
    const wrapped: string[] = []
    for (let width = 720; width <= 1100; width++) {
      await page.setViewportSize({ width, height: 800 })
      const row = await page.evaluate(() => {
        const nav = document.querySelector<HTMLElement>('.site-header')!
        const links = [...nav.querySelectorAll<HTMLElement>('.site-header__links a')].map(link => Math.round(link.getBoundingClientRect().top))
        const menu = nav.querySelector<HTMLElement>('.site-header__links')!.getBoundingClientRect()
        // The next thing on the row: the docked search's control (its holder is display: contents, so it has no
        // box of its own), else the buttons.
        const next = [...nav.querySelectorAll<HTMLElement>('.sl-dock *, .site-header__actions')]
          .filter(element => element.checkVisibility({ visibilityProperty: true }))
          .map(element => element.getBoundingClientRect())
          .filter(rect => rect.width > 0)
          .reduce((first, rect) => (rect.left < first.left ? rect : first))
        return { links, bar: nav.getBoundingClientRect().height, overflow: nav.scrollWidth - nav.clientWidth, overlap: menu.right > next.left, page: document.documentElement.scrollWidth - innerWidth }
      })
      // Every page link, on the bar's one 56 px row.
      const oneLine = row.links.length === expected.length && row.links.every(top => top === row.links[0]) && row.bar <= 56
      if (!oneLine || row.overflow > 0 || row.overlap || row.page > 0) wrapped.push(`${width}: ${JSON.stringify(row)}`)
    }
    expect(wrapped).toEqual([])
  })

  test('keeps the public Discord labelled public under Ask us and after a failed send', async ({ page, baseURL }) => {
    // The launch-day labels ("Ask in Discord") are for the closed form only; the real form's wording stays as it was.
    await page.addInitScript(() => { (window as { __turnstilePasses?: boolean }).__turnstilePasses = true })
    await mockNetwork(page, baseURL, [{ status: 500, body: { error: 'boom' } }])
    await openConfiguredFeedback(page)
    const ask = page.getByTestId('help-ask-public')
    const discord = ask.getByRole('link', { name: 'Ask in the public Discord (opens in a new tab)' })
    test.skip(await discord.count() === 0, 'build has no VITE_PUBLIC_DISCORD_INVITE_URL, so there is no Discord link')
    await expect(discord).toHaveText('Ask in the public Discord')
    await page.getByLabel('Your message').fill('Charts are blank')
    await page.getByLabel('I consent to submitting this text to StreamPulse support.').check()
    await page.getByTestId('support-form').locator('button[type="submit"]').click()
    await expect(page.getByTestId('support-form-error')).toBeVisible()
    // The card now lists the public places itself, so Ask us drops its own list.
    await expect(ask).toHaveCount(0)
    const alternatives = page.getByTestId('feedback-public-alternatives')
    await expect(alternatives.getByRole('link')).toHaveText(['Open a public issue on GitHub', 'Ask in the public Discord'])
    await expect(alternatives.getByRole('link', { name: 'Ask in the public Discord (opens in a new tab)' })).toBeVisible()
    await expect(alternatives).not.toContainText('Ask in Discord')
  })

  test.describe('keyboard and screen-reader paths', () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 })
      await page.addInitScript(() => { (window as { __turnstilePasses?: boolean }).__turnstilePasses = true })
    })

    const sendButton = (page: Page) => page.getByTestId('support-form').locator('button[type="submit"]')

    test('focus stays on Send while sending and after a failed send', async ({ page, baseURL }) => {
      await mockNetwork(page, baseURL, [{ status: 500, body: { error: 'boom' }, delayMs: 800 }])
      await openConfiguredFeedback(page)
      await page.getByLabel('Your message').fill('Pulse tab is blank')
      await page.getByLabel('I consent to submitting this text to StreamPulse support.').check()
      await sendButton(page).focus()
      await page.keyboard.press('Enter')
      await expect(page.getByTestId('support-form-loading')).toBeVisible()
      await expect(sendButton(page)).toBeFocused()
      await expect(page.getByTestId('support-form-error')).toHaveText("Couldn't send. Your message is still here.")
      await expect(page.getByRole('button', { name: 'Try again' })).toBeFocused()
      await expect(page.getByLabel('Your message')).toHaveValue('Pulse tab is blank')
    })

    test('an empty Send moves focus to the message box with its hint', async ({ page, baseURL }) => {
      await mockNetwork(page, baseURL)
      await openConfiguredFeedback(page)
      await sendButton(page).click()
      const box = page.getByLabel('Your message')
      await expect(box).toBeFocused()
      await expect(box).toHaveAttribute('aria-invalid', 'true')
      await expect(box).toHaveAccessibleDescription('Add a few words first.')
    })

    for (const [width, height] of [[390, 844], [1440, 900]] as const) {
      test(`the receipt names the team, a short reference with Copy, the full ID and the reply address at ${width}px`, async ({ page, context, baseURL }) => {
        await page.setViewportSize({ width, height })
        await context.grantPermissions(['clipboard-read', 'clipboard-write'])
        const caseId = 'd91b5942-fc50-410a-9b7e-82754d3feaf2'
        await mockNetwork(page, baseURL, [{ status: 201, body: { case_id: caseId } }, { status: 201, body: { case_id: 'a1b2c3d4-0000-4000-8000-000000000000' } }])
        await openConfiguredFeedback(page)
        await page.getByLabel('Your message').fill('Chart froze after 20 minutes')
        await page.getByLabel(/^Email/).fill('reader@example.com')
        await page.getByLabel('I consent to being contacted at this email about this report.').check()
        await page.getByLabel('I consent to submitting this text to StreamPulse support.').check()
        await sendButton(page).click()
        const done = page.getByTestId('support-form-success')
        await expect(done.getByText('Sent to the StreamPulse team')).toBeFocused()
        await expect(done.getByTestId('support-form-reference')).toHaveText('D91B5942')
        await expect(done.getByTestId('support-form-case-id')).toHaveText(`Full case ID: ${caseId}`)
        await expect(done.getByTestId('support-form-reply')).toHaveText("If we need more, we'll reply to reader@example.com. Writing again about this? Mention D91B5942.")
        await done.getByRole('button', { name: 'Copy reference D91B5942' }).click()
        await expect(done.getByText('Reference copied.')).toBeVisible()
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('D91B5942')
        // The short reference stays on one line; nothing scrolls sideways.
        const refBox = await done.getByTestId('support-form-reference').boundingBox()
        expect(refBox!.height).toBeLessThan(40)
        const { scrollWidth, innerWidth } = await noHorizontalScroll(page)
        expect(scrollWidth).toBeLessThanOrEqual(innerWidth)

        await page.getByRole('button', { name: 'Send something else' }).click()
        await page.getByLabel('Your message').fill('Love the minute chart')
        await page.getByLabel('I consent to submitting this text to StreamPulse support.').check()
        await sendButton(page).click()
        await expect(page.getByTestId('support-form-reply')).toHaveText("You didn't leave an email, so no reply needed — we read every message. Writing again about this? Mention A1B2C3D4.")
      })
    }

    test('a blocked bot check says so instead of looking like an outage, and Try again recovers once allowed', async ({ page, baseURL }) => {
      const challenge = { blocked: true }
      await mockNetwork(page, baseURL, [{ status: 201, body: { case_id: 'case-e2e-unblocked' } }], challenge)
      await page.goto('/help')
      await appPage(page)
      // The check script is first asked for when the form comes into view.
      await page.locator('#feedback').scrollIntoViewIfNeeded()
      const blocked = page.getByTestId('support-form-check-blocked')
      const off = page.getByTestId('support-form-unavailable')
      await expect(blocked.or(off)).toBeVisible()
      test.skip(await off.isVisible(), 'build has no VITE_TURNSTILE_SITE_KEY, so /help shows no form')
      await expect(blocked).toContainText('Your browser blocked the spam check — try again or disable blockers for this page.')
      await expect(off).toHaveCount(0)
      // An open form behind a blocked check: the card does not say it is closed.
      await expect(page.getByTestId('help-feedback')).toContainText('Send private feedback')
      await expect(page.getByTestId('help-feedback-sub')).toHaveText('Report a problem or share an idea. No account needed.')
      await expect(blocked.getByTestId('feedback-public-alternatives')).toContainText('Public alternatives. Anyone can read these')

      challenge.blocked = false
      await blocked.getByRole('button', { name: 'Try again' }).click()
      await expect(page.getByTestId('support-form')).toBeVisible()
      await expect(page.getByLabel('Your message')).toBeFocused()
      await expect.poll(() => page.evaluate(() => (window as { __turnstileRenders?: unknown[] }).__turnstileRenders?.length ?? 0)).toBe(1)
      await page.getByLabel('Your message').fill('Unblocked now')
      await page.getByLabel('I consent to submitting this text to StreamPulse support.').check()
      await sendButton(page).click()
      await expect(page.getByTestId('support-form-reference')).toHaveText('CASE-E2E')
    })

    test('"Send something else" puts focus in the message box', async ({ page, baseURL }) => {
      await mockNetwork(page, baseURL, [{ status: 200, body: { case_id: 'case-e2e-1' } }])
      await openConfiguredFeedback(page)
      await page.getByLabel('Your message').fill('An idea')
      await page.getByLabel('I consent to submitting this text to StreamPulse support.').check()
      await sendButton(page).click()
      await expect(page.getByTestId('support-form-success')).toContainText('case-e2e-1')
      await page.getByRole('button', { name: 'Send something else' }).click()
      await expect(page.getByLabel('Your message')).toBeFocused()
    })

    test('a bot-check error keeps the message, and Try again gets a fresh challenge', async ({ page, baseURL }) => {
      // The first challenge times out while the reader types; the fresh one Send
      // starts fails; the one after that passes.
      await page.addInitScript(() => { (window as { __turnstileErrors?: string[] }).__turnstileErrors = ['110600', '600010'] })
      await mockNetwork(page, baseURL, [{ status: 200, body: { case_id: 'case-e2e-check' } }])
      await openConfiguredFeedback(page)
      await page.getByLabel('Your message').fill('Human, honest')
      await page.getByLabel('I consent to submitting this text to StreamPulse support.').check()
      await expect(page.getByTestId('support-form').getByRole('alert')).toHaveCount(0)
      await sendButton(page).click()
      await expect(page.getByTestId('support-form-error')).toHaveText("The bot check didn't go through. Your message is still here; try again.")
      await expect(page.getByTestId('support-form-unavailable')).toHaveCount(0)
      await expect(page.getByLabel('Your message')).toHaveValue('Human, honest')
      await page.getByRole('button', { name: 'Try again' }).click()
      await expect(page.getByTestId('support-form-error')).toHaveCount(0)
      // The fresh challenge from that press is the first to pass.
      await expect.poll(() => page.evaluate(() => (window as { __turnstileIssued?: number }).__turnstileIssued ?? 0)).toBe(1)
      await sendButton(page).click()
      await expect(page.getByTestId('support-form-success')).toContainText('case-e2e-check')
    })

    test('the rate-limit alert keeps its words while the countdown ticks', async ({ page, baseURL }) => {
      await mockNetwork(page, baseURL, [{ status: 429, body: { error: 'rate_limited' } }])
      await openConfiguredFeedback(page)
      await page.getByLabel('Your message').fill('Again')
      await page.getByLabel('I consent to submitting this text to StreamPulse support.').check()
      await sendButton(page).click()
      const alert = page.getByTestId('support-form-rate-limit')
      await expect(alert).toHaveText('Too many attempts. Wait a minute, then try again. Your message is still here.')
      const countdown = page.getByTestId('support-rate-countdown')
      const first = await countdown.textContent()
      await expect.poll(() => countdown.textContent(), { timeout: 4_000 }).not.toBe(first)
      await expect(alert).toHaveText('Too many attempts. Wait a minute, then try again. Your message is still here.')
      await expect(sendButton(page)).toHaveAttribute('aria-disabled', 'true')
      await expect(sendButton(page)).toBeFocused()
    })

    test('a busy form (hourly ceiling) says so and offers the public places, not "too many attempts"', async ({ page, baseURL }) => {
      await mockNetwork(page, baseURL, [{ status: 429, body: { error: 'intake_busy' } }])
      await openConfiguredFeedback(page)
      await page.getByLabel('Your message').fill('First message today')
      await page.getByLabel('I consent to submitting this text to StreamPulse support.').check()
      await sendButton(page).click()
      const alert = page.getByTestId('support-form-rate-limit')
      await expect(alert).toHaveText('The feedback form is busy right now. Try again later this hour, or post publicly on one of the places below. Your message is still here.')
      await expect(page.getByTestId('feedback-public-alternatives')).toBeVisible()
      await expect(page.getByTestId('support-rate-countdown')).toHaveCount(0)
      await expect(page.getByLabel('Your message')).toHaveValue('First message today')
      await expect(sendButton(page)).toHaveAttribute('aria-disabled', 'true')
    })
  })
})
