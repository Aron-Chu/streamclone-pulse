import { t } from '../ui/uiText.ts'
import { useCallback, useState } from 'react'
import { supporterPerksAllowed, type SupporterCosmetics, type SupporterEntitlement } from '../shared/supporterAccount.ts'
import { supporterEarlyAccess } from '../shared/supporterEarlyAccess.ts'
import { supporterTenureForMonths } from '../shared/supporterPaint.ts'
import { SAMPLE_KIT } from '../supporter/kit.ts'
import { SupporterCosmeticControls } from './SupporterCosmeticControls.tsx'
import { useSupporterPaintStyle } from './SupporterPaintStyleFields.tsx'
import { SupporterJourney, type FramedSupporter } from './SupporterJourney.tsx'
import { SupporterChatBadgeControls } from './SupporterChatBadgeControls.tsx'
import { useChatBadgeListReceived } from './useChatBadges.ts'

/**
 * Account & Supporter, direction B "Your card" of the 2026-10-07 redesign:
 * your card (who you are, your membership, the crest ladder, and the one
 * action that matters now), the Your look studio (only you), Seen in chat
 * (public), then the account.
 *
 * A Supporter's card wears what they have equipped; everyone else's wears the
 * sample. One column (A, 1 Dec): the banner is the sample, the look being
 * tried on a small panel over the wallpaper being tried, then Looks at full
 * width, then the account. Nothing here grants anything: membership comes from
 * the worker's server-checked projection.
 *
 * Framed in the Settings window over Twitch (board supporter-door ★2A), it is
 * the window's Supporter tab: its heading, the card and Your look. Seen in
 * chat and the account stay on the StreamPulse page.
 */
export function SupporterAccountSection({ framed }: { framed?: FramedSupporter } = {}) {
  // `entitlement` is fresh, for the paid controls; `shown` is the last confirmed
  // membership on screen, which keeps the look through a failed refresh.
  const [entitlement, setEntitlement] = useState<SupporterEntitlement | null>(null)
  const [shown, setShown] = useState<SupporterEntitlement | null>(null)
  // The card's on-sale rule (checkout open to a Twitch account), which Your look follows too.
  const [onSale, setOnSale] = useState(false)
  const [chatListReceived, , chatKeysPinned] = useChatBadgeListReceived()
  const seenInChat = chatListReceived || (chatKeysPinned && entitlement?.state === 'ready' && entitlement.chatBadge !== undefined)
  const paint = useSupporterPaintStyle()
  const savedCosmetics = useCallback((cosmetics: SupporterCosmetics) => {
    const saved = (current: SupporterEntitlement | null) => current?.state === 'ready' ? { ...current, cosmetics } : current
    setEntitlement(saved)
    setShown(saved)
  }, [])
  const perks = supporterPerksAllowed(shown)
  const equipped = perks && shown?.state === 'ready' && shown.cosmetics?.enabled ? shown.cosmetics.finish : null
  // The card wears a Supporter's equipped paint, or the sample.
  const worn = perks ? equipped : SAMPLE_KIT.finish
  const tenure = perks && shown?.state === 'ready' ? supporterTenureForMonths(shown.supportPeriods) : SAMPLE_KIT.tenure
  // Seen in chat previews what others would see: your own crest, and paint only once equipped.
  const chatLook = { finish: equipped, paint: paint.style, tenure: shown?.state === 'ready' ? supporterTenureForMonths(shown.supportPeriods) : SAMPLE_KIT.tenure }
  // The server answered, but not with a membership the controls can use: the
  // read failed, is unavailable, or a refresh failed. Loading is the other pause.
  const unavailable = entitlement === null && shown !== null
  // Early access doesn't wait on the server: a failed read still lets the looks
  // be tried and equipped, unless the last answer was a membership (that pauses as before).
  const looksEntitlement = entitlement ?? (unavailable && supporterEarlyAccess(shown) ? shown : null)

  return (
    <section className="pulse-settings-page-section">
    <div className="pulse-supporter-settings">
      {framed ? <div className="pulse-sw-head"><div><h3 className="pulse-sw-h">{t(perks ? 'Your look' : 'Supporter')}</h3></div></div> : <div className="pulse-settings-workspace-heading">
        <h2>{t('Account & Supporter')}</h2>
        {/* Billing is promised only where there is billing to show. */}
        <p>{t(perks || onSale ? 'Your look on Twitch, your StreamPulse account, and billing.' : 'Supporter looks and your StreamPulse account.')}</p>
      </div>}
      <SupporterJourney
        onEntitlement={setEntitlement}
        onShown={setShown}
        onSaleChange={setOnSale}
        look={{ finish: worn, paint: paint.style }}
        publicCard={framed ? undefined : link => <SupporterChatBadgeControls entitlement={entitlement} unavailable={unavailable} look={chatLook} link={link} />}
        framed={framed}
      >
        {card => <SupporterCosmeticControls entitlement={looksEntitlement} unavailable={unavailable} onSale={onSale} tenure={tenure} onSaved={savedCosmetics} seenInChat={seenInChat} card={card} />}
      </SupporterJourney>
    </div>
    </section>
  )
}
