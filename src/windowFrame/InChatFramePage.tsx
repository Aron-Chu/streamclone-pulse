import { t } from '../ui/uiText.ts'
import { usePageLanguage } from '../ui/usePageLanguage.ts'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CHAT_BADGES_STYLE_ID, buildChatBadgeIndex, chatBadgeCss, decorateLine } from '../content/chatBadgeDom.ts'
import { NameEffects } from '../content/chatBadgeEffects.ts'
import { SupporterChatBadgeControls } from '../options/SupporterChatBadgeControls.tsx'
import { useSupporterPaintStyle } from '../options/SupporterPaintStyleFields.tsx'
import { useChatBadgeListReceived } from '../options/useChatBadges.ts'
import { CHAT_BADGE_PAINTS, CHAT_BADGE_TIERS, waveCode } from '../shared/chatBadges.ts'
import { ACCOUNT_REVISION_KEY, SUPPORTER_REVISION_KEY, supporterPerksAllowed, type SupporterEntitlement } from '../shared/supporterAccount.ts'
import { supporterTenureForMonths } from '../shared/supporterPaint.ts'
import { SAMPLE_KIT } from '../supporter/kit.ts'
import { ButtonIcon } from '../ui/ButtonIcon.tsx'
import { PulseSectionCard } from '../ui/PulseSectionCard.tsx'
import { WINDOW_FRAME_CLOSE, WINDOW_FRAME_PARENT_ORIGIN } from './frameProtocol.ts'
import { watchFrameVisibility, type FrameVisibility } from './visibilityGuard.ts'

/**
 * In chat, the Settings window's tab beside Supporter over Twitch (board
 * widgets-clip round 2, ★7A): our own page, framed like Supporter. Your line
 * is a chat line drawn by chat's own code (the crest, the paint and your name
 * effect, which plays once), then Seen in chat's card as on the StreamPulse
 * page, open. Because the page sits inside a Twitch tab, the worker lets it
 * read membership and turn Seen in chat on or off, nothing more
 * (windowFrameRules.ts, inChatFrameMayRun), and turning on first checks that
 * the browser reports this page fully in view and uncovered
 * (visibilityGuard.ts). Twitch's page never sees what happens here.
 */

export const IN_CHAT_TITLE = 'In chat'
export const IN_CHAT_INTRO = 'Preview your StreamPulse badge and name in Twitch chat.'
/** Two lines of chat around yours, as on the board. */
const AROUND = [['kestrel_fm', 'that peek was so clean'], ['mothwing', 'KEKW']] as const
const MESSAGE = 'GG that clutch was insane'

/** One chat line as Twitch draws it (the markup chat's own decorator reads). */
export function renderChatLine(doc: Document, login: string, message: string): HTMLElement {
  const line = doc.createElement('div')
  line.className = 'chat-line__message'
  line.setAttribute('data-a-user', login)
  const user = doc.createElement('span')
  user.className = 'chat-line__username'
  const name = doc.createElement('span')
  name.className = 'chat-author__display-name'
  name.textContent = login
  user.append(name)
  const body = doc.createElement('span')
  body.textContent = message
  line.append(user, doc.createTextNode(': '), body)
  return line
}

/** Your membership, read as the Supporter card reads it, and again when the worker signals a change. undefined while loading, null when it couldn't be read. */
function useEntitlement(): SupporterEntitlement | null | undefined {
  const [entitlement, setEntitlement] = useState<SupporterEntitlement | null>()
  useEffect(() => {
    let alive = true
    const read = (held?: true) => {
      void Promise.resolve(chrome.runtime.sendMessage(held ? { type: 'SUPPORTER_ENTITLEMENT', held } : { type: 'SUPPORTER_ENTITLEMENT' }))
        .then((reply: { type?: string; entitlement?: SupporterEntitlement } | undefined) => {
          if (alive) setEntitlement(reply?.type === 'SUPPORTER_ENTITLEMENT' ? reply.entitlement ?? null : null)
        })
        .catch(() => { if (alive) setEntitlement(null) })
    }
    read()
    const changed = (changes: Record<string, chrome.storage.StorageChange>) => {
      if (ACCOUNT_REVISION_KEY in changes) read()
      else if (SUPPORTER_REVISION_KEY in changes) read(true)
    }
    const storage = globalThis.chrome?.storage?.onChanged
    storage?.addListener(changed)
    return () => { alive = false; storage?.removeListener(changed) }
  }, [])
  return entitlement
}

export function InChatFrame() {
  usePageLanguage()
  const [note, setNote] = useState<string | null>(null)
  const entitlement = useEntitlement()
  const [, , keysPinned, , effect] = useChatBadgeListReceived()
  const paint = useSupporterPaintStyle()
  const lineHost = useRef<HTMLDivElement>(null)
  const effects = useRef<NameEffects | null>(null)
  const visibility = useRef<FrameVisibility | null>(null)

  // Watched from the start, so a press can ask whether the page was in view and uncovered before it.
  useEffect(() => {
    const watch = watchFrameVisibility()
    visibility.current = watch
    return () => watch.stop()
  }, [])

  // Escape closes the window around the frame, unless something here used it.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return
      window.parent.postMessage(WINDOW_FRAME_CLOSE, WINDOW_FRAME_PARENT_ORIGIN)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  // A Supporter's line wears their crest, equipped paint and name effect;
  // everyone else's wears the sample, as the Supporter card does.
  const perks = supporterPerksAllowed(entitlement)
  const ready = entitlement?.state === 'ready' ? entitlement : null
  const equipped = perks && ready?.cosmetics?.enabled ? ready.cosmetics.finish : null
  const tenure = perks && ready ? supporterTenureForMonths(ready.supportPeriods) : SAMPLE_KIT.tenure
  const login = perks ? ready?.chatBadge?.login ?? SAMPLE_KIT.name : SAMPLE_KIT.name
  const tier = Math.max(0, CHAT_BADGE_TIERS.indexOf(tenure))
  const paintCode = Math.max(0, CHAT_BADGE_PAINTS.indexOf((perks ? equipped : SAMPLE_KIT.finish) as typeof CHAT_BADGE_PAINTS[number]))
  const ownEffect = perks ? effect : 0
  const wave = waveCode(paint.style.wave)

  // Chat's own stylesheet for the crest and paint, once.
  useEffect(() => {
    if (document.getElementById(CHAT_BADGES_STYLE_ID)) return
    const style = document.createElement('style')
    style.id = CHAT_BADGES_STYLE_ID
    style.textContent = chatBadgeCss(false)
    document.head.append(style)
  }, [])

  // A fresh line per look, decorated by chat's own code; its name effect plays once.
  const loaded = entitlement !== undefined
  useLayoutEffect(() => {
    const host = lineHost.current
    if (!host || !loaded) return
    const mine = renderChatLine(document, login, MESSAGE)
    decorateLine(mine, 'native', buildChatBadgeIndex([['1', login, tier, paintCode, wave, ownEffect]]))
    host.replaceChildren(...AROUND.map(([who, text]) => renderChatLine(document, who, text)), mine)
    const name = mine.querySelector('.chat-author__display-name')
    if (name && ownEffect) (effects.current ??= new NameEffects(document)).play(name)
  }, [loaded, login, tier, paintCode, wave, ownEffect])

  async function openPage() {
    setNote(null)
    try {
      const result = await chrome.runtime.sendMessage({ type: 'OPEN_SETTINGS_HOST', section: 'supporter' }) as { type?: unknown; ok?: unknown } | undefined
      if (result?.type === 'OPEN_SETTINGS_HOST' && result.ok) return
    } catch { /* said below */ }
    setNote('Couldn’t open the StreamPulse page. Try again.')
  }

  // A read that failed, or a server that couldn't answer, is not a membership: the card says it can't check.
  const failed = entitlement === null || entitlement?.state === 'error' || (entitlement?.state === 'unavailable' && entitlement.reason !== 'not_deployed')

  return (
    <div className="pulse-wf">
      <main className="pulse-sw-page">
        <section className="pulse-settings-page-section">
          <div className="pulse-supporter-settings">
            <div className="pulse-sw-head"><div>
              <h3 className="pulse-sw-h">{IN_CHAT_TITLE}</h3>
              <p className="pulse-sw-intro">{keysPinned ? IN_CHAT_INTRO : 'Only you can see this preview. Badge sharing is unavailable in this version.'}</p>
            </div></div>
            <PulseSectionCard title="Your line">
              <div className="pulse-fx-sample">
                {perks ? null : <span className="pulse-fx-sample-label">{t('Sample')}</span>}
                <div ref={lineHost} className="pulse-fx-sample-line pulse-ic-chat" data-in-chat-line />
              </div>
            </PulseSectionCard>
            <SupporterChatBadgeControls
              entitlement={failed ? null : entitlement ?? null}
              unavailable={failed}
              look={{ finish: equipped, paint: paint.style, tenure }}
              framed={{ inView: () => visibility.current?.inView() ?? Promise.resolve(false), openPage: () => void openPage() }}
            />
          </div>
        </section>
      </main>
      <p className="pulse-mm-status" role="status">{note}</p>
    </div>
  )
}

/** Opened as its own tab: Seen in chat lives on the StreamPulse page. */
export function InChatAlone() {
  return (
    <main className="pulse-wf-alone">
      <h3 className="pulse-sw-h">{IN_CHAT_TITLE}</h3>
      <p>This page opens inside StreamPulse’s settings on Twitch. The StreamPulse page has Seen in chat.</p>
      <a className="pulse-secondary-btn" href={chrome.runtime.getURL('options/index.html#supporter')}>Open the StreamPulse page<ButtonIcon to="stay" /></a>
    </main>
  )
}
