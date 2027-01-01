import { describe, expect, it } from 'vitest'
import { pastVodThumbSrc } from '../src/ui/PastVodsSection.tsx'
import { twitchLivePreviewUrl } from '../src/shared/twitchPreview.ts'
import type { PastVodRow } from '../src/shared/messages.ts'

/**
 * A stream Twitch is still recording has no VOD picture yet, so its Past
 * streams row shows Twitch's live preview instead of a grey "VOD" box.
 */
const row = (over: Partial<PastVodRow>): PastVodRow => ({
  streamId: '1', title: 'Live now', startedAt: '2026-11-29T18:00:00Z', analyticsStatus: 'current-live', ...over,
} as PastVodRow)
const backend = 'https://api.streampulse.stream'

describe('Past streams thumbnail', () => {
  it('uses the live preview for the live row with no VOD picture', () => {
    expect(pastVodThumbSrc(row({ thumbnailUrl: '' }), 'QuietChan', backend))
      .toBe('https://static-cdn.jtvnw.net/previews-ttv/live_user_quietchan-160x90.jpg')
    // Twitch's "processing" picture sits on a host we do not load.
    expect(pastVodThumbSrc(row({ thumbnailUrl: 'https://vod-secure.twitch.tv/_404/404_processing_%{width}x%{height}.png' }), 'quietchan', backend))
      .toBe('https://static-cdn.jtvnw.net/previews-ttv/live_user_quietchan-160x90.jpg')
  })

  it('keeps the VOD picture when there is one, and no preview for a past row', () => {
    const vod = 'https://static-cdn.jtvnw.net/cf_vods/abc/thumb/thumb0-%{width}x%{height}.jpg'
    expect(pastVodThumbSrc(row({ thumbnailUrl: vod }), 'quietchan', backend)).toBe('https://static-cdn.jtvnw.net/cf_vods/abc/thumb/thumb0-80x45.jpg')
    expect(pastVodThumbSrc(row({ thumbnailUrl: '', analyticsStatus: 'synced' }), 'quietchan', backend)).toBeUndefined()
  })

  it('builds no preview from a login that is not a Twitch name', () => {
    expect(twitchLivePreviewUrl('../evil')).toBeUndefined()
    expect(twitchLivePreviewUrl('')).toBeUndefined()
  })
})
