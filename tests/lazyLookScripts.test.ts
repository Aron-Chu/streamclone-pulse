import { describe, expect, it, vi } from 'vitest'
import { HOSTED_CHUNK_FILES, injectHostedChunk, type ChunkScripting } from '../src/background/injectChunk.ts'
import { MESSAGE_SENDER_SCOPE, isSenderAuthorizedForMessage } from '../src/background/pulseBroadcastTargets.ts'
import { parseBackgroundRequest } from '../src/shared/parseBackgroundRequest.ts'

// The worker injects every on-request script through one helper (src/background/injectChunk.ts).
const injectAfterglow = (scripting: ChunkScripting, sender: chrome.runtime.MessageSender) => injectHostedChunk(scripting, sender, 'AFTERGLOW_SCRIPT')
const AFTERGLOW_SCRIPT_FILE = HOSTED_CHUNK_FILES.AFTERGLOW_SCRIPT
const injectWallpaper = (scripting: ChunkScripting, sender: chrome.runtime.MessageSender) => injectHostedChunk(scripting, sender, 'WALLPAPER_SCRIPT')
const WALLPAPER_SCRIPT_FILE = HOSTED_CHUNK_FILES.WALLPAPER_SCRIPT
const injectWallpaperCity = (scripting: ChunkScripting, sender: chrome.runtime.MessageSender) => injectHostedChunk(scripting, sender, 'WALLPAPER_CITY_SCRIPT')

/**
 * The lazy paths for the Afterglow header look, the panel wallpaper and the Moment Card drawer: the
 * worker injects one fixed script into the asking Twitch frame, in the
 * isolated world the content script shares, so neither weighs on the
 * size-gated content/twitch.js. No new permission: `scripting` and Twitch host
 * access exist.
 */
describe.each([
  ['AFTERGLOW_SCRIPT', injectAfterglow, AFTERGLOW_SCRIPT_FILE, 'content/afterglow.js'],
  ['WALLPAPER_SCRIPT', injectWallpaper, WALLPAPER_SCRIPT_FILE, 'content/wallpaper.js'],
  // Emote City's drawing, which the wallpaper engine asks for in its own frame the first time it draws Emote City.
  ['WALLPAPER_CITY_SCRIPT', injectWallpaperCity, HOSTED_CHUNK_FILES.WALLPAPER_CITY_SCRIPT, 'content/wallpaper-city.js'],
] as const)('%s injection', (type, inject, file, expected) => {
  it('injects the fixed script into the sender’s own tab and frame, in the isolated world', async () => {
    const executeScript = vi.fn().mockResolvedValue([{ result: undefined }])
    expect(await inject({ executeScript }, { id: 'ext', frameId: 0, tab: { id: 42 } as chrome.tabs.Tab })).toBe(true)
    expect(executeScript).toHaveBeenCalledExactlyOnceWith({ target: { tabId: 42, frameIds: [0] }, world: 'ISOLATED', files: [expected] })
    expect(file).toBe(expected)
  })

  it('does nothing without a sending tab, and reports a failed injection instead of throwing', async () => {
    const executeScript = vi.fn().mockRejectedValue(new Error('Cannot access contents of the page'))
    expect(await inject({ executeScript }, { id: 'ext' })).toBe(false)
    expect(await inject({ executeScript }, { id: 'ext', tab: { id: -1 } as chrome.tabs.Tab })).toBe(false)
    expect(executeScript).not.toHaveBeenCalled()
    expect(await inject({ executeScript }, { id: 'ext', frameId: 0, tab: { id: 7 } as chrome.tabs.Tab })).toBe(false)
  })

  it('takes no file, tab or frame from the caller, and only a top-frame Twitch tab or an extension page may ask', () => {
    expect(parseBackgroundRequest({ type })).toEqual({ type })
    for (const extra of [{ files: ['evil.js'] }, { tabId: 1 }, { frameId: 3 }, { world: 'MAIN' }]) {
      expect(parseBackgroundRequest({ type, ...extra })).toBeNull()
    }
    expect(MESSAGE_SENDER_SCOPE[type]).toBe('twitch-any')
    const extensionId = 'abcdefghijklmnopabcdefghijklmnop'
    expect(isSenderAuthorizedForMessage(type, undefined, { id: extensionId, frameId: 0, tab: { url: 'https://www.twitch.tv/xqc' } }, extensionId)).toBe(true)
    expect(isSenderAuthorizedForMessage(type, undefined, { id: extensionId, frameId: 2, tab: { url: 'https://www.twitch.tv/xqc' } }, extensionId)).toBe(false)
    expect(isSenderAuthorizedForMessage(type, undefined, { id: extensionId, frameId: 0, tab: { url: 'https://example.com/' } }, extensionId)).toBe(false)
    expect(isSenderAuthorizedForMessage(type, undefined, { id: 'another-extension', frameId: 0, tab: { url: 'https://www.twitch.tv/xqc' } }, extensionId)).toBe(false)
  })
})
