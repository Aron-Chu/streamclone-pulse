/**
 * Twitch and Kick on the hub (STR-107 board picks 1B 2C 3A, 8 Dec). The wire's Kick rows leave `liveChannels` for
 * `kickLiveChannels`, so every other list stays Twitch only. With no Kick row nothing changes: one Busiest strip, no
 * chips, no switch. With Kick rows Busiest now is a Twitch strip and a Kick strip with their own ids, each tile has
 * its platform's chip, a line says when Kick counts may be partly missing, and the All / Twitch / Kick choice is kept on the device.
 */
import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { channelHref } from '../src/lib/hubBusiest'
import { normalizePublicHub, type HubLiveChannel, type PublicHubInput } from '../src/lib/publicHub'
import { HubV5Busiest } from '../src/ui/components/hub/v5/HubV5Busiest'
import { HubV5PlatformSwitch } from '../src/ui/components/hub/v5/HubV5PlatformSwitch'
import { HUB_PLATFORM_KEY, useHubPlatform } from '../src/ui/components/hub/v5/useHubPlatform'

vi.mock('../../packages/analytics-console/src/utils/twitchBoxArt.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../packages/analytics-console/src/utils/twitchBoxArt.ts')>()),
  isTwitchOfflinePreview: vi.fn(async () => false),
}))

afterEach(() => {
  cleanup()
  window.localStorage.clear()
})

const MIN = 60_000
const END = Date.UTC(2026, 11, 8, 18, 0)

/** A synced row with a full 5-minute window ending at END. */
function row(login: string, perMin: number, extra: Partial<HubLiveChannel> & { platform?: unknown } = {}): HubLiveChannel {
  return {
    login,
    displayName: login,
    category: 'Just Chatting',
    viewers: 100,
    chatPerMin: perMin,
    seventvPerMin: 0,
    coverageState: 'synced',
    trendPct: 0,
    screenerV1: {
      version: 1,
      measuredAt: END,
      baselineKind: 'current_stream_measured_average',
      state: 'ready',
      currentWindow: { start: END - 5 * MIN, end: END, expectedMinutes: 5, measuredMinutes: 5, coveragePct: 100 },
      baselineWindow: null,
      baselineMeasuredMinutes: 40,
      evidence: null,
      chat: { state: 'ready', currentPerMin: perMin, baselinePerMin: perMin, multiplier: 1, baselineMeasuredMinutes: 40 },
      emotes: null,
    },
    ...extra,
  } as HubLiveChannel
}

const hubInput = (liveChannels: unknown[], extra: Partial<PublicHubInput> = {}): PublicHubInput => ({
  generatedAt: new Date(END).toISOString(),
  poolSize: 1000,
  liveChannels: liveChannels as HubLiveChannel[],
  moments: [],
  livePulseMoments: [],
  ...extra,
})

describe('the hub answer with Kick rows', () => {
  it('leaves a hub with no Kick row exactly as before', () => {
    const hub = normalizePublicHub(hubInput([row('xqc', 300), row('pokimane', 120)], { kickPoolSize: 25 }))
    expect(hub.liveChannels.map((c) => c.login)).toEqual(['xqc', 'pokimane'])
    expect('kickLiveChannels' in hub).toBe(false)
    expect('kickPoolSize' in hub).toBe(false)
    expect(hub.liveChannels.every((c) => !('platform' in c) && !('partlyCounted' in c))).toBe(true)
  })

  it('moves Kick rows to kickLiveChannels, keeps Twitch rows Twitch, and drops a platform it does not know', () => {
    const hub = normalizePublicHub(hubInput([
      row('xqc', 300, { platform: 'twitch' as unknown as 'kick' }),
      row('kaizenkid', 200, { platform: 'kick', partlyCounted: true }),
      row('mikasu', 90, { platform: 'kick', partlyCounted: 'yes' as unknown as boolean }),
      row('elsewhere', 500, { platform: 'youtube' as unknown as 'kick' }),
      row('pokimane', 120, { partlyCounted: true }),
    ], { kickPoolSize: 25 }))
    expect(hub.liveChannels.map((c) => c.login)).toEqual(['xqc', 'pokimane'])
    // a Twitch row never carries a platform or the Kick-only flag
    expect(hub.liveChannels.every((c) => !('platform' in c) && !('partlyCounted' in c))).toBe(true)
    expect(hub.kickLiveChannels?.map((c) => [c.login, c.platform, c.partlyCounted ?? false])).toEqual([
      ['kaizenkid', 'kick', true],
      ['mikasu', 'kick', false],
    ])
    expect(hub.kickLiveChannels?.[0]?.screenerV1?.currentWindow).toMatchObject({ expectedMinutes: 5, measuredMinutes: 5 })
    expect(hub.kickPoolSize).toBe(25)
  })

  it('keeps Kick rows through a saved copy read back', () => {
    const once = normalizePublicHub(hubInput([row('xqc', 300), row('kaizenkid', 200, { platform: 'kick' })], { kickPoolSize: 25 }))
    const again = normalizePublicHub(once)
    expect(again.liveChannels.map((c) => c.login)).toEqual(['xqc'])
    expect(again.kickLiveChannels?.map((c) => c.login)).toEqual(['kaizenkid'])
    expect(again.kickPoolSize).toBe(25)
  })

  it('links a Kick channel under /kick, never /analytics', () => {
    expect(channelHref({ login: 'kick', platform: 'kick' })).toBe('/kick/kick')
    expect(channelHref({ login: 'xqc' })).toMatch(/^\/analytics\//)
  })
})

/** Said once for the Kick strip, when any of its rows is partly counted. */
const PARTLY = 'Some Kick messages may be missing from these counts'

const TWITCH = [row('xqc', 300), row('pokimane', 120)]
const KICK = [row('kaizenkid', 200, { platform: 'kick' } as Partial<HubLiveChannel>), row('rookroost', 90, { platform: 'kick', partlyCounted: true } as Partial<HubLiveChannel>)]

const FACE = 'https://files.kick.com/images/user/676/profile_image/conversion/a-medium.webp'
const LIVE = 'https://web.kick.com/api/v1/channels/668/thumbnail.jpeg'
/** The same two rows with a face on the first: enough for the row to be tiles and not the one line. */
const KICK_TILES = [{ ...KICK[0]!, profileImageUrl: FACE }, KICK[1]!]

const busiest = (props: Partial<Parameters<typeof HubV5Busiest>[0]> = {}) =>
  render(<MemoryRouter><HubV5Busiest live={TWITCH} nowMs={END + MIN} poolSize={1000} {...props} /></MemoryRouter>)

describe('Busiest now with Kick rows', () => {
  it('ranks the six-field Kick response by recent average and keeps the Twitch window separate', () => {
    const wire = Array.from({ length: 9 }, (_, i) => ({
      login: 'fixture' + i, platform: 'kick', chatPerMin: i + 1, emotesPerMin: 1,
      ...(i === 0 ? { coverageState: 'synced' } : { coverageState: 'partial_tracking', partlyCounted: true }),
    }))
    const hub = normalizePublicHub(hubInput([...TWITCH, ...wire]))
    const { container } = busiest({ live: hub.liveChannels, kick: hub.kickLiveChannels })
    const strip = container.querySelector('[data-platform="kick"]')!
    const tiles = strip.querySelectorAll('[data-login]')
    expect(tiles).toHaveLength(9)
    expect(tiles[0].getAttribute('data-login')).toBe('fixture8')
    // one line for the strip, not a tag on each tile (Hub parts, 30 Dec)
    expect([...strip.querySelectorAll('.hp-part')].map((el) => el.textContent)).toEqual([PARTLY])
    expect(strip.textContent).toMatch(/recent average/i)
    expect(tiles[0].querySelector('.hv5-vh')?.textContent).toContain('recent average, up to 35 minutes, partly counted')
    expect(strip.querySelector('a')).toBeNull()
    expect(container.querySelectorAll('[data-platform="twitch"] [data-login]')).toHaveLength(2)
    // the two strips cover different times: the header speaks for neither, and each line names its own
    expect(container.querySelector('.hv5-bzv-meta')?.textContent).toBe('Chat messages per minute')
    expect(container.querySelector('.hv5-bzv-rh .hv5-bzv-cue')).toBeNull()
    expect(container.querySelector('[data-platform="twitch"] .hv5-bzv-cue')?.textContent).toBe('Live · last 5 min')
    expect(strip.querySelector('.hv5-bzv-cue')?.textContent).toBe('Recent average, up to 35 min')
    fireEvent.click(screen.getByRole('button', { name: 'About Busiest now' }))
    const tip = document.querySelector('.hv5-pre')!.textContent!.split('\n\n')
    // not comparing them comes first, then each platform's own rule under its own name
    expect(tip[0]).toBe('Twitch and Kick cover different times here, so don’t compare their numbers.')
    expect(tip[1]).toMatch(/^Twitch: chat per minute over the last 5 full minutes \(.+\)\.$/)
    expect(tip[2]).toBe('Kick: each channel’s average chat per minute, over up to the last 35 minutes. Some may have just gone offline.')
    expect(tip).toHaveLength(3)
  })

  it('has nothing to compare in the (i) while Twitch has no window', () => {
    const kick = normalizePublicHub(hubInput([{ login: 'plain', platform: 'kick', chatPerMin: 3, coverageState: 'synced' }])).kickLiveChannels
    const { container } = busiest({ kick, live: [] })
    expect(container.querySelector('.hv5-bzv-meta')?.textContent).toBe('Chat messages per minute')
    fireEvent.click(screen.getByRole('button', { name: 'About Busiest now' }))
    expect(document.querySelector('.hv5-pre')!.textContent).toMatch(/^Kick: each channel’s average chat per minute/)
  })

  it('is one line of names and numbers while the server sends Kick no picture and no face', () => {
    const wire = Array.from({ length: 9 }, (_, i) => ({ login: `plain${i}`, platform: 'kick', chatPerMin: 90 - i, coverageState: 'partial_tracking', partlyCounted: true }))
    const kick = normalizePublicHub(hubInput(wire)).kickLiveChannels
    const { container } = busiest({ kick, live: [row('xqc', 300, { category: '' })] })
    const strip = container.querySelector<HTMLElement>('[data-platform="kick"]')!
    const line = strip.querySelector('ol.hp-line')!
    // no tiles, initials, arrows or links: the names and their numbers only
    expect(strip.querySelector('.hp-tile, .hp-mono, .hv5-bzc-pg, .hv5-bzc-track, img, a, button')).toBeNull()
    expect(line.hasAttribute('data-all')).toBe(false)
    const first = line.querySelector('li')!
    expect([...first.querySelectorAll('[aria-hidden]')].map((el) => el.textContent)).toEqual(['1', 'plain0', '90', 'chat/min'])
    expect(first.querySelector('.hp-nm')?.getAttribute('title')).toBe('plain0')
    expect(first.querySelector('.hv5-vh')?.textContent).toBe('plain0, 90 chat messages per minute, recent average, up to 35 minutes, partly counted, rank 1 of 9.')
    expect(line.getAttribute('aria-labelledby')).toBe('hv5-busy-h hv5-busy-kk-h')
    // a Twitch tile sent no category still says so
    expect(container.querySelector('[data-login="xqc"] .hp-gm')?.textContent).toBe('No category')
    cleanup()
    // Kick alone: nothing pages the line, so it shows every channel
    expect(busiest({ kick, platform: 'kick' }).container.querySelector('ol.hp-line')?.hasAttribute('data-all')).toBe(true)
  })

  it('turns from the line to tiles when pictures arrive, and keeps the tiles if a read comes without them', () => {
    const view = (kick: HubLiveChannel[]) => <MemoryRouter><HubV5Busiest live={TWITCH} kick={kick} nowMs={END + MIN} poolSize={1000} /></MemoryRouter>
    const { container, rerender } = render(view(KICK))
    const kick = container.querySelector<HTMLElement>('[data-platform="kick"]')!
    expect(kick.querySelector('.hp-line')).not.toBeNull()
    rerender(view(KICK_TILES))
    expect(kick.querySelector('.hp-line')).toBeNull()
    expect(kick.querySelectorAll('.hp-tile')).toHaveLength(2)
    expect(within(kick).getByRole('button', { name: 'Next Kick channels' })).toBeTruthy()
    rerender(view(KICK))
    expect(kick.querySelector('.hp-line')).toBeNull()
    expect(kick.querySelectorAll('.hp-tile')).toHaveLength(2)
  })

  const sent = (login: string, extra: object = {}) => ({ login, platform: 'kick', chatPerMin: 30, coverageState: 'synced', ...extra })

  it('draws a Kick tile as a Twitch one once the server sends its picture, face, game and viewers', () => {
    const kick = normalizePublicHub(hubInput([
      sent('one', { displayName: 'One', category: 'Just Chatting', viewers: 25_900, profileImageUrl: FACE, livePictureUrl: LIVE }),
      sent('two', { chatPerMin: 20 }),
    ])).kickLiveChannels
    const { container } = busiest({ kick, live: [row('xqc', 300)] })
    const tile = container.querySelector('[data-login="one"]')!
    const picture = tile.querySelector<HTMLImageElement>('img.hv5-bzv-prev')!
    // Kick answers 400 to a query and refuses a CORS read, so neither goes on its address
    const [address, minute] = picture.getAttribute('src')!.split('#')
    expect(address).toBe(LIVE)
    expect(minute).toMatch(/^\d+$/)
    expect(picture.hasAttribute('crossorigin')).toBe(false)
    // Privacy says Kick never gets the page's address: the live picture and both faces
    const sends = [...tile.querySelectorAll('img')].map((img) => img.getAttribute('referrerpolicy'))
    expect(sends).toEqual(['no-referrer', 'no-referrer', 'no-referrer'])
    fireEvent.load(picture)
    expect(tile.querySelector('img.hv5-bzv-prev[data-shown]')).not.toBeNull()
    expect(tile.querySelector('.hp-watch')?.textContent).toBe('25.9K watching')
    expect(tile.querySelector('.hp-gm')?.textContent).toBe('Just Chatting')
    expect(tile.querySelector<HTMLImageElement>('.hp-face img')?.getAttribute('src')).toBe(FACE)
    expect(tile.querySelector('.hv5-vh')?.textContent).toContain('Kick’s live picture, can be a few minutes old.')
    // the row sent neither still takes a picture's place, so the strip is one height
    const other = container.querySelector('[data-login="two"]')!
    expect(other.querySelector('.hp-pic')).not.toBeNull()
    expect(other.querySelector('img')).toBeNull()
    expect(other.querySelector('.hp-gm')?.textContent).toBe('Kick')
  })

  it('drops back to the face when Kick’s picture fails', () => {
    const kick = normalizePublicHub(hubInput([sent('one', { profileImageUrl: FACE, livePictureUrl: LIVE })])).kickLiveChannels
    const { container } = busiest({ kick, live: [row('xqc', 300)] })
    fireEvent.error(container.querySelector('[data-login="one"] img.hv5-bzv-prev')!)
    expect(container.querySelector('[data-login="one"] img.hv5-bzv-prev')).toBeNull()
    expect(container.querySelector('[data-login="one"] .hp-pic img')?.getAttribute('src')).toBe(FACE)
  })

  it('takes a Kick picture only from Kick, and gives a Twitch row none', () => {
    const bad = ['https://example.com/a.jpg', `${LIVE}?t=1`, 'http://web.kick.com/api/v1/channels/668/thumbnail.jpeg', 'https://web.kick.com/api/v1/channels/../thumbnail.jpeg', 7]
    const hub = normalizePublicHub(hubInput([
      ...bad.map((livePictureUrl, i) => sent(`bad${i}`, { livePictureUrl, profileImageUrl: 'https://files.kick.com/emotes/1/fullsize' })),
      row('xqc', 300, { livePictureUrl: LIVE }),
    ]))
    expect(hub.kickLiveChannels).toHaveLength(bad.length)
    for (const c of hub.kickLiveChannels!) expect([c.livePictureUrl, c.profileImageUrl]).toEqual([undefined, undefined])
    expect(hub.liveChannels[0]).not.toHaveProperty('livePictureUrl')
  })

  it('keeps the 5-minute line on Twitch alone, beside Kick averages', () => {
    const kick = normalizePublicHub(hubInput([{ login: 'plain', platform: 'kick', chatPerMin: 3, coverageState: 'synced' }])).kickLiveChannels
    const { container } = busiest({ kick, platform: 'twitch' })
    expect(container.querySelector('.hv5-bzv-meta')?.textContent).toBe('Chat messages per minute · last 5 min')
    expect(container.querySelector('.hv5-bzv-rh .hv5-bzv-cue')?.textContent).toBe('Live')
    expect(container.querySelector('.hv5-bzp-sh .hv5-bzv-cue')).toBeNull()
  })

  it('never upgrades incomplete evidence, invalid rates or unknown coverage to measured chat', () => {
    const kick = normalizePublicHub(hubInput([
      { login: 'partial', platform: 'kick', chatPerMin: 3, coverageState: 'partial_tracking', partlyCounted: true },
      { login: 'missing', platform: 'kick', chatPerMin: 7, coverageState: 'partial_tracking' },
      { login: 'unknown', platform: 'kick', chatPerMin: 9, coverageState: 'unknown' },
      { login: 'bad', platform: 'kick', chatPerMin: '7', coverageState: 'synced' },
      { login: 'zero', platform: 'kick', chatPerMin: 0, coverageState: 'synced' },
    ])).kickLiveChannels
    const { container } = busiest({ kick, platform: 'kick' })
    expect([...container.querySelectorAll('[data-login]')].map((tile) => tile.getAttribute('data-login'))).toEqual(['partial'])
    expect(container.querySelector('.hv5-bzv-meta')?.textContent).toBe('Chat messages per minute · recent average, up to 35 min')
    expect(container.textContent).not.toMatch(/last 5 min|5-min counts unavailable|Live/)
  })


  it('is today\'s one strip with no Kick row: its ids, no chips, no note', () => {
    const { container } = busiest()
    expect(container.querySelector('#hv5-busy-track')).not.toBeNull()
    expect(container.querySelector('.hp-nm')?.getAttribute('title')).toBe('xqc')
    expect(container.querySelector('.hp-gm')?.getAttribute('title')).toBe('Just Chatting')
    expect(container.querySelectorAll('.hv5-bzc-track')).toHaveLength(1)
    expect(container.querySelector('.hv5-pchip, .hp-part, .hv5-bzp-row')).toBeNull()
    expect(screen.getByRole('button', { name: 'Next channels' })).toBeTruthy()
  })

  it('discloses a narrow ranking only when most synced rows miss the shared five minutes', () => {
    const partial = (login: string) => {
      const entry = row(login, 900)
      const screener = entry.screenerV1!
      return { ...entry, screenerV1: { ...screener, currentWindow: { ...screener.currentWindow!, measuredMinutes: 4 } } }
    }
    const live = [TWITCH[0]!, partial('alpha'), partial('beta')]
    const { container } = busiest({ live, kick: KICK })
    expect(container.querySelector('[data-ranking-coverage]')?.textContent).toContain('Only 1 of 3 synced Twitch channels')
    expect(container.querySelector('[data-platform="twitch"] [data-login]')?.getAttribute('data-login')).toBe('xqc')
    cleanup()
    expect(busiest({ live, kick: KICK, platform: 'kick' }).container.querySelector('[data-ranking-coverage]')).toBeNull()
    cleanup()
    expect(busiest({ live: live.slice(0, 2) }).container.querySelector('[data-ranking-coverage]')).toBeNull()
    cleanup()
    expect(busiest({ live: live.slice(1) }).container.querySelector('[data-ranking-coverage]')).toBeNull()
  })

  it('draws a Twitch strip and a Kick strip with their own ids, chips and lines', () => {
    const { container } = busiest({ kick: KICK_TILES, kickPoolSize: 25 })
    expect(container.querySelector('#hv5-busy-track')).toBeNull()
    const ids = [...container.querySelectorAll('[id]')].map((el) => el.id)
    expect(new Set(ids).size).toBe(ids.length)
    const twitch = container.querySelector<HTMLElement>('[data-platform="twitch"]')!
    const kick = container.querySelector<HTMLElement>('[data-platform="kick"]')!
    expect(within(twitch).getByRole('heading', { level: 3 }).textContent).toBe('Twitch')
    expect(within(kick).getByRole('heading', { level: 3 }).textContent).toBe('Kick')
    expect(twitch.querySelector('.hv5-bzp-n')?.textContent).toBe('1,000 channels tracked')
    expect(kick.querySelector('.hv5-bzp-n')?.textContent).toBe('25 channels tracked')
    // no /kick pages yet: no "All Kick channels" link to a Not found page (CodeRabbit, 11 Dec)
    expect(within(kick).queryByRole('link', { name: 'All Kick channels' })).toBeNull()
    expect(within(twitch).getByRole('link', { name: 'All Twitch channels' }).getAttribute('href')).toBe('#channels')
    // both strips are as fresh as the header, so neither line repeats its cue
    expect(container.querySelector('.hv5-bzp-sh .hv5-bzv-cue')).toBeNull()
    // each strip pages on its own line; the section's header has no pager
    expect(container.querySelector('.hv5-bzv-rh .hv5-bzc-pg')).toBeNull()
    expect(within(kick).getByRole('button', { name: 'Next Kick channels' }).getAttribute('aria-controls')).toBe('hv5-busy-kk-track')
    // initials carry no chip: it would cover them, and the strip's line names the site
    expect(twitch.querySelector('.hv5-pchip')).toBeNull()
    expect([...kick.querySelectorAll('.hp-face')].map((f) => [f.querySelector('.hv5-pchip')?.textContent, f.querySelector('.hp-mono') != null])).toEqual([['K', false], [undefined, true]])
    cleanup()
    const profileImageUrl = 'https://static-cdn.jtvnw.net/jtv_user_pictures/abc-profile_image-300x300.png'
    const faces = busiest({ live: TWITCH.map((r) => ({ ...r, profileImageUrl })), kick: KICK }).container
    expect([...faces.querySelectorAll('[data-platform="twitch"] .hp-face .hv5-pchip')].map((c) => c.textContent)).toEqual(['T', 'T'])
  })

  it('keeps a Kick tile unlinked until the Kick pages exist, with no Twitch picture, and says once that counts may be partly missing', () => {
    const { container } = busiest({ kick: KICK_TILES, kickPoolSize: 25 })
    const kick = container.querySelector<HTMLElement>('[data-platform="kick"]')!
    const tiles = [...kick.querySelectorAll<HTMLElement>('.hp-tile')]
    expect(tiles.map((t) => [t.tagName, t.hasAttribute('data-nolink')])).toEqual([['DIV', true], ['DIV', true]])
    expect(kick.querySelector('a')).toBeNull()
    // Twitch tiles stay links to their pages
    const twitch = container.querySelector<HTMLElement>('[data-platform="twitch"]')!
    expect([...twitch.querySelectorAll('.hp-tile')].every((t) => t.tagName === 'A' && t.getAttribute('href')?.startsWith('/analytics/'))).toBe(true)
    expect(kick.querySelector('img.hv5-bzv-prev')).toBeNull()
    expect(kick.querySelector('.hv5-bzp-sh .hp-part')?.textContent).toBe(PARTLY)
    expect(tiles.map((t) => t.querySelector('.hp-gm')?.textContent)).toEqual(['Just Chatting', 'Just Chatting'])
    expect(tiles[1].querySelector('.hv5-vh')?.textContent).toContain('chat messages per minute, partly counted,')
  })

  it('gives a strip its own cue when it is not as fresh as the header says', () => {
    const late = (r: HubLiveChannel): HubLiveChannel => ({
      ...r,
      screenerV1: { ...r.screenerV1!, currentWindow: { ...r.screenerV1!.currentWindow!, start: END - 15 * MIN, end: END - 10 * MIN } },
    })
    const { container } = busiest({ kick: KICK.map(late), kickPoolSize: 25 })
    expect(container.querySelector('.hv5-bzv-rh .hv5-bzv-cue')?.textContent).toBe('Live')
    expect(container.querySelector('[data-platform="twitch"] .hv5-bzv-cue')).toBeNull()
    const own = container.querySelector('[data-platform="kick"] .hv5-bzp-sh .hv5-bzv-cue')
    expect(own?.getAttribute('data-cue')).toBe('stale')
    expect(own?.textContent).toMatch(/^Not updated since /)
    cleanup()
    // Kick alone: the header is Kick's, so the line does not repeat it
    const kickOnly = busiest({ kick: KICK.map(late), platform: 'kick' }).container
    expect(kickOnly.querySelector('.hv5-bzv-rh .hv5-bzv-cue')?.getAttribute('data-cue')).toBe('stale')
    expect(kickOnly.querySelector('.hv5-bzp-sh .hv5-bzv-cue')).toBeNull()
  })

  it('binds the one strip again when Kick rows leave, with the same Twitch count', () => {
    const added: EventTarget[] = []
    const add = HTMLOListElement.prototype.addEventListener
    const spy = vi.spyOn(HTMLOListElement.prototype, 'addEventListener').mockImplementation(function (this: HTMLOListElement, type: string, ...rest: unknown[]) {
      if (type === 'wheel') added.push(this)
      return (add as (...a: unknown[]) => void).call(this, type, ...rest)
    })
    try {
      const view = (kick?: HubLiveChannel[]) => <MemoryRouter><HubV5Busiest live={TWITCH} kick={kick} nowMs={END + MIN} poolSize={1000} /></MemoryRouter>
      const { container, rerender } = render(view())
      rerender(view(KICK))
      expect(container.querySelector('#hv5-busy-track')).toBeNull()
      rerender(view())
      const track = container.querySelector('#hv5-busy-track')
      expect(track).not.toBeNull()
      // the restored strip's own <ol> has the wheel listener, not only the one that was removed
      expect(added).toContain(track)
    } finally {
      spy.mockRestore()
    }
  })

  it('shows one platform alone when the switch says so', () => {
    const kickOnly = busiest({ kick: KICK, platform: 'kick' }).container
    expect(kickOnly.querySelector('[data-platform="twitch"]')).toBeNull()
    expect(kickOnly.querySelector('[data-platform="kick"]')).not.toBeNull()
    cleanup()
    const twitchOnly = busiest({ kick: KICK, platform: 'twitch' }).container
    expect(twitchOnly.querySelector('[data-platform="kick"]')).toBeNull()
    expect(twitchOnly.querySelector('[data-platform="twitch"]')).not.toBeNull()
  })
})

describe('the All / Twitch / Kick switch', () => {
  it('is All while the hub has no Kick rows, whatever was saved', () => {
    window.localStorage.setItem(HUB_PLATFORM_KEY, 'kick')
    expect(renderHook(() => useHubPlatform(false)).result.current[0]).toBe('all')
    expect(renderHook(() => useHubPlatform(false, 'kick')).result.current[0]).toBe('all')
    expect(renderHook(() => useHubPlatform(true, 'unknown')).result.current[0]).toBe('kick')
    expect(renderHook(() => useHubPlatform(true)).result.current[0]).toBe('kick')
  })

  it('keeps the choice on this device and ignores a value it does not know', () => {
    window.localStorage.setItem(HUB_PLATFORM_KEY, 'youtube')
    const hook = renderHook(() => useHubPlatform(true))
    expect(hook.result.current[0]).toBe('all')
    act(() => hook.result.current[1]('twitch'))
    expect(hook.result.current[0]).toBe('twitch')
    expect(window.localStorage.getItem(HUB_PLATFORM_KEY)).toBe('twitch')
  })

  it('marks the pressed button', () => {
    const onChange = vi.fn()
    render(<HubV5PlatformSwitch value="twitch" onChange={onChange} />)
    const group = screen.getByRole('group', { name: 'Platform' })
    expect(within(group).getAllByRole('button').map((b) => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([
      ['All', 'false'],
      ['Twitch', 'true'],
      ['Kick', 'false'],
    ])
    fireEvent.click(within(group).getByRole('button', { name: 'Kick' }))
    expect(onChange).toHaveBeenCalledWith('kick')
  })
})
