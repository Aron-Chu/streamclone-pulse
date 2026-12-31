import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CHAT_EFFECTS_SCRIPT } from '../src/background/chatEffectsRuntime.ts'
import { HOSTED_CHUNK_FILES, RECAP_BEST_FILE } from '../src/background/injectChunk.ts'
import { manifestEnglishText } from '../scripts/lib/manifest-messages.mjs'

/**
 * The Chrome Web Store listing copy tracks the current draft and store
 * package: every requested host is justified, the free features are described,
 * and the Support URL is the site's support page.
 */
const listing = readFileSync('docs/pulse-extension/chrome-web-store-listing.md', 'utf8')
const readme = readFileSync('store/cws/README.md', 'utf8')
const manifest = JSON.parse(readFileSync('manifests/cws.json', 'utf8')) as { version: string; description: string; permissions: string[]; host_permissions: string[] }
const screenshots = JSON.parse(readFileSync('store/cws/screenshots/manifest.json', 'utf8')) as { files: string[]; dims: { width: number; height: number } }
const section = (heading: string) => {
  const start = listing.indexOf(heading)
  expect(start, heading).toBeGreaterThan(-1)
  const next = listing.indexOf('\n## ', start + heading.length)
  return listing.slice(start, next === -1 ? undefined : next)
}

describe('Chrome Web Store candidate listing', () => {
  it('justifies every permission and host the store manifest requests, and nothing more', () => {
    const justifications = section('## Permission justifications (0.3.4 store candidate)')
    for (const permission of manifest.permissions) expect(justifications).toContain(`### ${permission}`)
    for (const host of manifest.host_permissions) expect(justifications).toContain(host)
    expect(justifications).not.toMatch(/localhost|127\.0\.0\.1/)
    const hostField = section('### Host permissions (one field)')
    const justifiedHosts = [...new Set(hostField.match(/https:\/\/[^\s:,`]+\/\*/g) ?? [])]
    expect(justifiedHosts.sort()).toEqual([...manifest.host_permissions].sort())
    expect(manifest.permissions).toEqual(['storage', 'scripting', 'identity'])
  })

  it('names every packaged file the worker puts into a Twitch tab, and no other', () => {
    // One line may name two files that load together: "content/a.js and content/b.js:".
    const named = [...section('### scripting').matchAll(/^- (content\/[^:]+):/gm)].flatMap(match => match[1].split(' and '))
    expect(named).toHaveLength(new Set(named).size)
    expect(named.sort()).toEqual([...Object.values(HOSTED_CHUNK_FILES), RECAP_BEST_FILE, 'content/chat-badges.js', ...CHAT_EFFECTS_SCRIPT.files, 'content/clip-press.js'].sort())
  })

  it('keeps a text of at most 1,000 characters for each permission 0.3.4 requests', () => {
    for (const heading of ['### storage', '### scripting', '### Host permissions (one field)']) {
      const field = section(heading)
      const next = field.indexOf('\n### ')
      const texts = [...field.slice(0, next).matchAll(/```\n([\s\S]*?)\n```/g)].map(match => match[1].length)
      expect(Math.min(...texts), heading).toBeLessThanOrEqual(1000)
    }
    expect(section('### identity').split('\n### ')[0]).toContain('**Not for 0.3.4.**')
  })

  it('matches the current listing summary to both package manifests within the store limit', () => {
    const summary = /```\n([\s\S]*?)\n```/.exec(section('### Summary'))![1]
    // Both manifests name the summary as __MSG_extDescription__; English lives in public/_locales/en.
    const shipped = JSON.parse(readFileSync('manifest.json', 'utf8')) as { description: string }
    expect(summary).toBe(manifestEnglishText(shipped, 'public/_locales').description)
    expect(summary).toBe(manifestEnglishText(manifest, 'public/_locales').description)
    expect(summary.length).toBeLessThanOrEqual(132)
    expect(summary).toMatch(/stats/i)
    expect(summary).toContain('7TV')
  })

  it('matches the candidate summary and free-feature description without a pricing promise', () => {
    expect(manifest.version).toBe('0.3.4')
    const draft = readFileSync('store/cws/listing-0.3.1.md', 'utf8')
    const english = manifestEnglishText(manifest, 'public/_locales')
    for (const heading of ['### Item name', '### Summary', '### Detailed description']) {
      const extract = (doc: string) => /```\n([\s\S]*?)\n```/.exec(doc.slice(doc.indexOf(heading)))![1]
      expect(extract(listing)).toBe(extract(draft))
      if (heading === '### Item name') expect(extract(listing)).toBe(english.name)
      if (heading === '### Summary') expect(extract(listing)).toBe(english.description)
    }
    const description = /```\n([\s\S]*?)\n```/.exec(section('### Detailed description'))![1]
    expect(description).toContain('Free, with no account needed.')
    expect(description).toContain('Settings → Panel → Language')
    expect(description).toContain('Some advanced controls and notices remain in English.')
    for (const language of ['English', 'Spanish', 'Brazilian Portuguese', 'Japanese', 'Traditional Chinese']) {
      expect(description).toContain(language)
    }
    expect(description).toContain('GitHub')
    expect(description).not.toMatch(/Supporter|US\$|\/month|on sale/i)
  })

  it("says near the top that live charts cover only Twitch's busiest channels", () => {
    const description = section('### Detailed description')
    const line = "Live charts cover Twitch's busiest channels. Other channels may show past data or no data."
    expect(description).toContain(line)
    expect(description.indexOf(line)).toBeLessThan(description.indexOf('• '))
  })

  it('keeps unavailable Protect and email flows out of the store fields', () => {
    const fields = section('## Next store candidate: 0.3.4 listing fields') + section('## Permission justifications (0.3.4 store candidate)')
    expect(fields).not.toMatch(/Protect|beta access key|Twitch OAuth|Email address for optional sign-in|free Pulse account/i)
  })

  it('points Support at the site support page and keeps the live listing category', () => {
    expect(listing).toContain('| Support URL | `https://streampulse.stream/support` |')
    expect(readme).toContain('**Support URL:** https://streampulse.stream/support')
    expect(section('### Category')).toContain('`Social Networking`')
  })

  it('lists the regenerated 1280×800 screenshot set the README describes', () => {
    expect(screenshots.dims).toEqual({ width: 1280, height: 800 })
    for (const file of screenshots.files) {
      expect(readme).toContain(`screenshots/${file}`)
      const png = readFileSync(`store/cws/screenshots/${file}`)
      expect(png.readUInt32BE(16)).toBe(1280)
      expect(png.readUInt32BE(20)).toBe(800)
    }
  })

  it('answers privacy practices for the linked-account path the package contains', () => {
    const privacy = section('## Privacy practices for the local sign-in candidate')
    for (const category of ['Personally identifiable information', 'Authentication information', 'User activity']) {
      expect(privacy).toContain(`| ${category} | **Yes**`)
    }
    expect(section('### identity')).toContain('Continue with Twitch')
    expect(section('### identity')).toContain('identity.launchWebAuthFlow')
    expect(section('### identity')).not.toContain('user:read:follows')
    const storage = section('### storage')
    expect(storage).not.toContain('Nothing in local storage is synced or uploaded')
    expect(storage).toContain('7, 30 or 90 days')
    expect(storage).toContain('separate opt-in')
    expect(storage).toContain('Notes and pictures stay local')
  })

  it('keeps the six live disclosures at Yes and marks the 0.2.7 answers historical', () => {
    const map = section('## What data StreamPulse handles (0.3.3)')
    const live = [...map.matchAll(/^\| ([^|:]+): \*\*Yes\*\* \|/gm)].map(match => match[1])
    expect(live.sort()).toEqual([
      'Authentication information', 'Financial and payment information', 'Personally identifiable information',
      'User activity', 'Web history', 'Website content',
    ])
    const old = section('## Privacy practices (dashboard) for 0.2.7')
    expect(old).toContain('Historical. Do not copy these answers.')
    expect(old).not.toMatch(/\| Personally identifiable information \| No \|/)
  })

  it('keeps permissions apart from data handling, and the new store copy a proposal', () => {
    expect(section('## Two different questions')).toMatch(/\*\*Chrome permissions\*\*[\s\S]*\*\*What data StreamPulse handles\*\*/)
    const proposal = section('## Proposed store copy · not submitted')
    const copy = proposal.split('\n').filter(line => line.startsWith('>')).join('\n')
    expect(copy).toContain('This can reveal which Twitch page you opened.')
    expect(copy).not.toMatch(/nothing leaves|no personal data|never tracks|anonymous/i)
    // Signed out is not silent: My Moments still looks up chat counts.
    expect(copy).toContain('Opening My Moments can send StreamPulse a stream ID and a time window to load chat counts, even with sync off.')
    expect(copy).toContain('It sends eligible watches for that account, including earlier ones on this device.')
    expect(copy).not.toMatch(/watched moments stay on this device/i)
  })

  it('justifies scripting with the injections the extension actually makes', () => {
    const scripting = section('### scripting')
    expect(scripting).toContain('gql.twitch.tv')
    // The quick-settings Supporter card's script was removed with the card.
    expect(scripting).not.toContain('content/supporter-card.js')
    expect(scripting).toContain('content/afterglow.js')
    expect(scripting).toContain('content/wallpaper.js')
    expect(scripting).toContain('content/moment-frames.js')
    expect(scripting).toContain('content/catch-me-up.js')
    expect(scripting).toContain('content/settings-window.js')
    expect(scripting).toContain('content/chat-effects.js')
    expect(scripting).toContain('content/chat-frames.js')
    expect(scripting).toContain('content/chat-page.js')
    expect(scripting).toContain('content/glass.js')
    expect(scripting).toContain('12 by 20')
    expect(scripting).toContain('content/clip-press.js')
    expect(scripting).toContain('Clip on Twitch')
    expect(scripting).not.toMatch(/clip-pal|momentsnip|bar's Clip button/i)
    const firefox = readFileSync('docs/pulse-extension/firefox-amo-submission.md', 'utf8')
    expect(firefox).toContain('Clip on Twitch')
    expect(firefox).toContain(RECAP_BEST_FILE)
    expect(firefox).not.toMatch(/clip-pal|momentsnip|bar's Clip button/i)
    expect(scripting).toContain('channel avatar')
    expect(scripting).toContain('does not need this permission')
  })
})

/**
 * The archived 0.2.7 draft keeps its own release copy. The candidate checks
 * above follow the current manifests as the store summaries change.
 */
describe('Chrome Web Store listing draft (0.2.7)', () => {
  const draft = readFileSync('store/cws/listing-0.2.7.md', 'utf8')
  const field = (heading: string) => {
    const start = draft.indexOf(heading)
    expect(start, heading).toBeGreaterThan(-1)
    return /```\n([\s\S]*?)\n```/.exec(draft.slice(start))![1]
  }

  it('preserves the archived 0.2.7 summary within the store limit', () => {
    const summary = field('### Summary')
    expect(summary).toBe('Twitch chat stats and 7TV emote trends: a live Pulse chart of chat activity, Top Moments you can jump to, and stream recaps.')
    expect(summary.length).toBeLessThanOrEqual(132)
  })

  it('drops the Supporter and pricing paragraph and says the features are free', () => {
    const description = field('### Detailed description')
    expect(description).not.toMatch(/Supporter|US\$|\/month|on sale/i)
    expect(description).toContain('• Free, with no account needed.')
    expect(description).not.toMatch(/Protect|beta access key|Twitch OAuth|free Pulse account/i)
  })

  it("keeps the busiest-channels line above the 'What you get' list", () => {
    const description = field('### Detailed description')
    const line = "Live charts cover Twitch's busiest channels; other channels show past data or nothing."
    expect(description.indexOf(line)).toBeGreaterThan(-1)
    expect(description.indexOf(line)).toBeLessThan(description.indexOf('What you get:'))
    expect(description.indexOf('What you get:')).toBeLessThan(description.indexOf('• '))
  })

  it('names both promo tiles, which exist at their store sizes', () => {
    for (const [file, width, height] of [['small-promo-440x280.png', 440, 280], ['marquee-1400x560.png', 1400, 560]] as const) {
      expect(draft).toContain(`store/cws/icons/${file}`)
      const png = readFileSync(`store/cws/icons/${file}`)
      expect(png.readUInt32BE(16)).toBe(width)
      expect(png.readUInt32BE(20)).toBe(height)
    }
  })
})
