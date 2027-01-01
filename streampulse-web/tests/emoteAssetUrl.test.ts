import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  absolutizeEmoteAssetUrl,
  emoteDisplaySrc,
  emoteSrcSet,
  emoteUrlForScale,
  isAllowedEmoteImageUrl,
  isBackendEmoteProxyUrl,
  preferResolvableEmoteUrl,
  sanitizeEmoteImageUrl,
  staticTwitchEmoteUrl,
  keepEmotesStill,
  stillEmoteUrl,
} from '../src/lib/emoteAssetUrl'

vi.mock('../src/lib/apiClient', () => ({
  getBackendUrl: () => 'https://api.streampulse.stream',
}))

describe('isAllowedEmoteImageUrl / sanitizeEmoteImageUrl', () => {
  it('allows known HTTPS emote CDNs and hosted proxy', () => {
    expect(isAllowedEmoteImageUrl('https://cdn.7tv.app/emote/abc/4x.webp')).toBe(true)
    expect(sanitizeEmoteImageUrl('https://cdn.7tv.app/emote/abc/4x.webp')).toBe(
      'https://cdn.7tv.app/emote/abc/4x.webp',
    )
    expect(isAllowedEmoteImageUrl('https://static-cdn.jtvnw.net/emoticons/v2/25/default/dark/2.0')).toBe(true)
    expect(isAllowedEmoteImageUrl('https://cdn.frankerfacez.com/emoticon/1/4')).toBe(true)
    expect(isAllowedEmoteImageUrl('https://cdn.betterttv.net/emote/abc/3x')).toBe(true)
    expect(isAllowedEmoteImageUrl('https://api.streampulse.stream/emotes/uuid/1x.webp')).toBe(true)
    expect(sanitizeEmoteImageUrl('/emotes/uuid/1x.webp')).toBe(
      'https://api.streampulse.stream/emotes/uuid/1x.webp',
    )
  })

  it('rejects javascript, data, http, and unknown hosts', () => {
    expect(sanitizeEmoteImageUrl('javascript:alert(1)')).toBeUndefined()
    expect(sanitizeEmoteImageUrl('data:image/png;base64,xx')).toBeUndefined()
    expect(sanitizeEmoteImageUrl('http://cdn.7tv.app/emote/abc/4x.webp')).toBeUndefined()
    expect(sanitizeEmoteImageUrl('https://evil.example/x.webp')).toBeUndefined()
    expect(sanitizeEmoteImageUrl('https://evil.cdn.7tv.app/emote/x.webp')).toBeUndefined()
  })
})

describe('absolutizeEmoteAssetUrl', () => {
  it('prefixes backend-relative emote paths', () => {
    expect(absolutizeEmoteAssetUrl('/emotes/abc/1x.webp')).toBe(
      'https://api.streampulse.stream/emotes/abc/1x.webp',
    )
  })

  it('leaves absolute URLs unchanged', () => {
    const url = 'https://cdn.7tv.app/emote/01/test/4x.webp'
    expect(absolutizeEmoteAssetUrl(url)).toBe(url)
  })
})

describe('isBackendEmoteProxyUrl', () => {
  it('detects relative and absolute proxy paths', () => {
    expect(isBackendEmoteProxyUrl('/emotes/uuid/1x.webp')).toBe(true)
    expect(isBackendEmoteProxyUrl('https://api.streampulse.stream/emotes/uuid/1x.webp')).toBe(true)
    expect(isBackendEmoteProxyUrl('https://cdn.7tv.app/emote/abc/4x.webp')).toBe(false)
  })
})

describe('preferResolvableEmoteUrl', () => {
  it('prefers CDN over backend proxy on bucket rows', () => {
    expect(
      preferResolvableEmoteUrl(
        '/emotes/local-uuid/1x.webp',
        'https://cdn.7tv.app/emote/provider-id/4x.webp',
      ),
    ).toBe('https://cdn.7tv.app/emote/provider-id/4x.webp')
  })

  it('keeps direct CDN when bucket already has it', () => {
    const cdn = 'https://cdn.7tv.app/emote/abc/4x.webp'
    expect(preferResolvableEmoteUrl(cdn, 'https://cdn.frankerfacez.com/emoticon/1/4')).toBe(cdn)
  })

  it('drops disallowed hosts instead of binding them to img src', () => {
    expect(preferResolvableEmoteUrl('https://evil.example/x.webp', 'javascript:alert(1)')).toBeUndefined()
  })
})

describe('emoteUrlForScale / emoteSrcSet', () => {
  it('transforms 7TV URLs across 1x/2x/4x', () => {
    const base = 'https://cdn.7tv.app/emote/abc/4x.webp'
    expect(emoteUrlForScale(base, '1x')).toBe('https://cdn.7tv.app/emote/abc/1x.webp')
    expect(emoteUrlForScale(base, '2x')).toBe('https://cdn.7tv.app/emote/abc/2x.webp')
    expect(emoteUrlForScale(base, '4x')).toBe('https://cdn.7tv.app/emote/abc/4x.webp')
    // An ordinary card/row picture stops at 2x; the 4x file is for a picture drawn 64 px or wider.
    expect(emoteSrcSet(base)).toBe(
      'https://cdn.7tv.app/emote/abc/1x.webp 1x, https://cdn.7tv.app/emote/abc/2x.webp 2x',
    )
    expect(emoteSrcSet(base, 64)).toBe(
      'https://cdn.7tv.app/emote/abc/1x.webp 1x, https://cdn.7tv.app/emote/abc/2x.webp 2x, https://cdn.7tv.app/emote/abc/4x.webp 4x',
    )
  })

  it('transforms Twitch CDN URLs across 1.0/2.0/3.0', () => {
    const base = 'https://static-cdn.jtvnw.net/emoticons/v2/25/default/dark/2.0'
    expect(emoteUrlForScale(base, '1x')).toContain('/1.0')
    expect(emoteUrlForScale(base, '2x')).toContain('/2.0')
    expect(emoteUrlForScale(base, '4x')).toContain('/3.0')
    expect(emoteSrcSet(base)).toContain('1x')
    expect(emoteSrcSet(base)).toContain('2x')
  })

  it('transforms FFZ URLs across 1/2/4', () => {
    const base = 'https://cdn.frankerfacez.com/emote/12345/4'
    expect(emoteUrlForScale(base, '1x')).toBe('https://cdn.frankerfacez.com/emote/12345/1')
    expect(emoteUrlForScale(base, '2x')).toBe('https://cdn.frankerfacez.com/emote/12345/2')
    expect(emoteUrlForScale(base, '4x')).toBe('https://cdn.frankerfacez.com/emote/12345/4')
    expect(emoteSrcSet(base)).toContain('1x')
    expect(emoteSrcSet(base)).not.toContain('4x')
    expect(emoteSrcSet(base, 72)).toContain('4x')
  })

  it('transforms BTTV URLs across 1x/2x/3x, keeping any file extension', () => {
    const base = 'https://cdn.betterttv.net/emote/5f1b0186cf6d2144653d2970/3x'
    expect(emoteUrlForScale(base, '1x')).toBe('https://cdn.betterttv.net/emote/5f1b0186cf6d2144653d2970/1x')
    expect(emoteUrlForScale(base, '2x')).toBe('https://cdn.betterttv.net/emote/5f1b0186cf6d2144653d2970/2x')
    // BTTV's biggest file is 3x.
    expect(emoteUrlForScale(base, '4x')).toBe('https://cdn.betterttv.net/emote/5f1b0186cf6d2144653d2970/3x')
    expect(emoteUrlForScale('https://cdn.betterttv.net/emote/abc/3x.webp', '1x')).toBe('https://cdn.betterttv.net/emote/abc/1x.webp')
    expect(emoteUrlForScale('https://cdn.betterttv.net/emote/abc/1x.gif', '2x')).toBe('https://cdn.betterttv.net/emote/abc/2x.gif')
    expect(emoteUrlForScale('https://cdn.betterttv.net/emote/abc/2x.png', '4x')).toBe('https://cdn.betterttv.net/emote/abc/3x.png')
    // A real 1x/2x pair, not the 3x file for every density (about 1 MB on a busy page).
    expect(emoteSrcSet(base)).toBe(
      'https://cdn.betterttv.net/emote/5f1b0186cf6d2144653d2970/1x 1x, https://cdn.betterttv.net/emote/5f1b0186cf6d2144653d2970/2x 2x',
    )
    expect(emoteDisplaySrc(base, 28)).toBe('https://cdn.betterttv.net/emote/5f1b0186cf6d2144653d2970/1x')
  })

  it('defaults small display src to 1x not 4x', () => {
    const base = 'https://cdn.7tv.app/emote/abc/4x.webp'
    expect(emoteDisplaySrc(base, 28)).toBe('https://cdn.7tv.app/emote/abc/1x.webp')
  })

  it("uses Twitch's still file at 20 px or less and the animated one above that", () => {
    const base = 'https://static-cdn.jtvnw.net/emoticons/v2/emotesv2_abc/default/dark/2.0'
    expect(staticTwitchEmoteUrl(base)).toBe('https://static-cdn.jtvnw.net/emoticons/v2/emotesv2_abc/static/dark/2.0')
    expect(staticTwitchEmoteUrl('https://cdn.7tv.app/emote/abc/1x.webp')).toBe('https://cdn.7tv.app/emote/abc/1x.webp')
    expect(staticTwitchEmoteUrl('https://evil.example/emoticons/v2/x/default/dark/2.0')).toBe('https://evil.example/emoticons/v2/x/default/dark/2.0')
    expect(staticTwitchEmoteUrl(undefined)).toBeUndefined()
    expect(emoteDisplaySrc(base, 20)).toBe('https://static-cdn.jtvnw.net/emoticons/v2/emotesv2_abc/static/dark/1.0')
    expect(emoteDisplaySrc(base, 24)).toBe('https://static-cdn.jtvnw.net/emoticons/v2/emotesv2_abc/default/dark/1.0')
  })
})

describe('stillEmoteUrl', () => {
  it('names each service’s still file, and none where there is none', () => {
    expect(stillEmoteUrl('https://static-cdn.jtvnw.net/emoticons/v2/425618/default/dark/2.0')).toBe('https://static-cdn.jtvnw.net/emoticons/v2/425618/static/dark/2.0')
    expect(stillEmoteUrl('https://cdn.7tv.app/emote/01FZ975PV8000B4AWRZNMVNEXN/2x.webp')).toBe('https://cdn.7tv.app/emote/01FZ975PV8000B4AWRZNMVNEXN/2x_static.webp')
    expect(stillEmoteUrl('https://cdn.betterttv.net/emote/64025d94e1d9a8e7b288508b/2x')).toBe('https://cdn.betterttv.net/emote/64025d94e1d9a8e7b288508b/static/2x.webp')
    expect(stillEmoteUrl('https://cdn.frankerfacez.com/emoticon/390924/2')).toBeUndefined()
    expect(stillEmoteUrl(undefined)).toBeUndefined()
  })
})

describe('keepEmotesStill', () => {
  const at = (scale: string) => `https://cdn.7tv.app/emote/01FZ975PV8000B4AWRZNMVNEXN/${scale}.webp`
  const draw = (srcset = '') => {
    const img = document.createElement('img')
    if (srcset) img.setAttribute('srcset', srcset)
    img.setAttribute('src', at('1x'))
    document.body.append(img)
    return img
  }
  let stop = () => {}
  const start = (reduced: boolean) => { vi.stubGlobal('matchMedia', () => ({ matches: reduced })); stop = keepEmotesStill() }
  afterEach(() => { stop(); document.body.replaceChildren(); vi.unstubAllGlobals() })

  it('leaves the pictures alone unless less motion was asked for', async () => {
    const img = draw()
    start(false)
    await Promise.resolve()
    expect(img.getAttribute('src')).toBe(at('1x'))
  })

  it('asks for the still file of a served picture, one drawn later and one whose address changes', async () => {
    const served = draw()
    start(true)
    expect(served.getAttribute('src')).toBe(at('1x_static'))
    const later = draw(`${at('1x')} 1x, ${at('2x')} 2x`)
    await Promise.resolve()
    expect(later.getAttribute('src')).toBe(at('1x_static'))
    expect(later.getAttribute('srcset')).toBe(`${at('1x_static')} 1x, ${at('2x_static')} 2x`)
    later.setAttribute('src', at('2x'))
    await Promise.resolve()
    expect(later.getAttribute('src')).toBe(at('2x_static'))
  })

  it('goes back to the usual file where there is no still one, before the page’s own fallback runs', async () => {
    const srcset = `${at('1x')} 1x, ${at('2x')} 2x`
    const img = draw(srcset), pageFallback = vi.fn()
    img.addEventListener('error', pageFallback)
    start(true)
    img.dispatchEvent(new Event('error'))
    expect(img.getAttribute('src')).toBe(at('1x'))
    expect(img.getAttribute('srcset')).toBe(srcset)
    expect(pageFallback).not.toHaveBeenCalled()
    await Promise.resolve()
    expect(img.getAttribute('src')).toBe(at('1x'))
    // The usual file failing too is a real failure, and the page hears of it.
    img.dispatchEvent(new Event('error'))
    expect(pageFallback).toHaveBeenCalledOnce()
  })
})
