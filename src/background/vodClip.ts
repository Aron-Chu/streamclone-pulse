import { buildTwitchVodUrl } from '../shared/pastVods.ts'
import { packagedBuildMatches } from './injectChunk.ts'

/**
 * Executed once in the new tab's isolated world. Keep this self-contained.
 * A normal VOD URL, including one copied from this tab, never arms a press.
 */
export async function pressAtReplay(vodId: string, seconds: number): Promise<boolean> {
  const deadline = Date.now() + 25_000
  const sameReplay = () => location.origin === 'https://www.twitch.tv' && location.pathname === '/videos/' + vodId
  const editing = () => Array.from(document.querySelectorAll<HTMLElement>(
    '[aria-label="Close Clip Editor Popup"],[data-a-target=clip-title-input],[placeholder="Add a title (required)" i],[role=dialog][aria-label="Create Clip" i]',
  )).some(el => el.offsetWidth)
  const delay = () => new Promise<void>(resolve => setTimeout(resolve, 150))
  const note = document.createElement('div')
  note.setAttribute('role', 'status')
  note.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);max-width:90vw;background:#18181b;color:white;padding:12px 16px;border-radius:8px;z-index:2147483647;font:14px system-ui;pointer-events:none'
  const status = (text: string) => {
    if (!sameReplay() || !document.body) return
    const line = 'StreamPulse · ' + text
    if (line !== note.textContent) note.textContent = line
    if (!note.isConnected) document.body.append(note)
  }
  let keepExplanation = false
  const explain = (text: string) => {
    keepExplanation = true
    status(text)
    setTimeout(() => note.remove(), 9000)
    return false
  }
  const target = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((n, i) => (i ? String(n).padStart(2, '0') : n)).join(':')
  // A disabled button is also a normal loading state on a fresh Twitch tab.
  // Only correct a short, observed playback drift while waiting for controls.
  let disabledSince = 0
  let loginSince = 0
  let viewerInteracted = false
  const keepPosition = () => { viewerInteracted = true }
  document.addEventListener('pointerdown', keepPosition, true)
  document.addEventListener('keydown', keepPosition, true)
  document.addEventListener('visibilitychange', keepPosition)
  let reached = false
  let corrected = false
  let ad = false
  try {
    while (sameReplay() && Date.now() < deadline) {
      if (editing()) return false
      const playing = Array.from(document.querySelectorAll<HTMLVideoElement>('.video-player video,[data-a-target=video-player] video'))
        .filter(v => v.offsetWidth && v.offsetHeight && v.checkVisibility?.({ visibilityProperty: true }) !== false)
      const video = playing.length === 1 ? playing[0] : null
      const player = video?.closest('.video-player,[data-a-target=video-player]')
      ad = !!player?.querySelector('[data-a-target=video-ad-label],[data-a-target=video-ad-countdown]')
      status(ad ? 'Waiting for the ad to finish…' : 'Opening Twitch’s clip editor at ' + target + '…')
      if (!video || !player || video.seeking || video.readyState < 2 || !Number.isFinite(video.duration)
          || !Number.isFinite(video.currentTime) || document.hidden || ad) {
        await delay()
        continue
      }
      // Twitch briefly paints a signed-out header while restoring an account.
      // Only act on a stable sign-in prompt, even when no Clip control exists.
      if (document.querySelector('[data-a-target=login-button]')) {
        if (!loginSince) loginSince = Date.now()
        if (Date.now() - loginSince >= 1800) return explain('Sign in to Twitch to clip this moment.')
        await delay()
        continue
      }
      loginSince = 0
      const offset = video.currentTime - seconds
      if (offset >= -2 && offset <= 6) reached = true
      if (offset < -2 || offset > 6) {
        if (reached && offset > 6 && offset < 12 && !viewerInteracted && !corrected && !video.paused) {
          corrected = true
          video.currentTime = seconds
        }
        await delay()
        continue
      }
      // Pass the exact control to the isolated presser. A document-wide
      // second lookup can select an unrelated or hidden stale player.
      const candidates = Array.from(player.querySelectorAll<HTMLButtonElement>(
        'button:is([data-a-target=player-clip-button],[aria-label=Clip i],[aria-label="Clip (alt+x)" i])',
      )).filter(button => button.offsetWidth && button.offsetHeight && !button.closest('[hidden],[inert]')
        && button.checkVisibility?.({ visibilityProperty: true }) !== false
        && button.closest('.video-player,[data-a-target=video-player]') === player)
      const dedicated = candidates.filter(button => button.dataset.aTarget === 'player-clip-button')
      const choices = dedicated.length ? dedicated : candidates
      if (choices.length !== 1) { await delay(); continue }
      const control = choices[0]
      if (control.disabled || control.getAttribute('aria-disabled') === 'true') {
        if (!disabledSince) disabledSince = Date.now()
        if (Date.now() - disabledSince >= 3500) return explain('Clipping is disabled for this replay.')
        await delay()
        continue
      }
      if (typeof globalThis.__pulseClipPress !== 'function') break
      status('Waiting for Twitch’s clip editor at ' + target + '…')
      globalThis.__pulseClipPress(() => {}, control)
      const until = Date.now() + 8000
      while (sameReplay() && Date.now() < until) {
        if (editing()) return true
        await delay()
      }
      break
    }
    if (document.querySelector('[data-a-target=login-button]')) return explain('Sign in to Twitch to clip this moment.')
    if (ad) return explain('Wait for the ad to finish, then try Clip again.')
    return explain('Editor didn’t open. Go to ' + target + ' and press Alt+X in the player.')
  } finally {
    // Remove progress on success, an existing draft, navigation or exceptions.
    document.removeEventListener('pointerdown', keepPosition, true)
    document.removeEventListener('keydown', keepPosition, true)
    document.removeEventListener('visibilitychange', keepPosition)
    if (!sameReplay() || editing() || !keepExplanation) note.remove()
  }
}

// A second press while the first tab is loading shares its outcome.
const pending = new Map<string, Promise<boolean>>()

export function openReplayClip(vodId: string, seconds: number): Promise<boolean> {
  const key = vodId + ':' + seconds
  const existing = pending.get(key)
  if (existing) return existing
  const result = launchReplayClip(vodId, seconds).finally(() => pending.delete(key))
  pending.set(key, result)
  return result
}

/** Bind the request to the tab we create, never an existing viewer tab. */
async function launchReplayClip(vodId: string, seconds: number): Promise<boolean> {
  if (!(await packagedBuildMatches())) return false
  const url = buildTwitchVodUrl(vodId, seconds)
  const { id } = await chrome.tabs.create({ url })
  if (id == null) return false
  // tabs.create can resolve before navigation commits. Never inject into a redirect.
  const until = Date.now() + 10000
  while (Date.now() < until) {
    const tab = await chrome.tabs.get(id)
    if (tab.url === url) {
      const target = { tabId: id, frameIds: [0] }
      // The media can play while unrelated page scripts still load. Begin
      // watching the committed VOD immediately. Only pressAtReplay can act,
      // after it has matched the replay, video time and enabled control.
      await chrome.scripting.executeScript({ target, world: 'ISOLATED', injectImmediately: true, files: ['content/clip-press.js'] })
      const [reply] = await chrome.scripting.executeScript({
        target, world: 'ISOLATED', injectImmediately: true, func: pressAtReplay, args: [vodId, seconds],
      })
      return reply?.result === true
    }
    if (tab.url && tab.url !== 'about:blank') return false
    await new Promise(resolve => setTimeout(resolve, 150))
  }
  return false
}
