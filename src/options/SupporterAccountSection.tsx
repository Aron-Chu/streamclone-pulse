import { t } from '../ui/uiText.ts'
import { useCallback, useState } from 'react'
import { ACCOUNT_PAGE } from '../ui/settingsWindow/settingsIndex.ts'
import { supporterPerksAllowed, type SupporterCosmetics, type SupporterEntitlement } from '../shared/supporterAccount.ts'
import { supporterEarlyAccess } from '../shared/supporterEarlyAccess.ts'
import { supporterTenureForMonths } from '../shared/supporterPaint.ts'
import { SAMPLE_KIT } from '../supporter/kit.ts'
import { SupporterCosmeticControls } from './SupporterCosmeticControls.tsx'
import { useSupporterPaintStyle } from './SupporterPaintStyleFields.tsx'
import { SupporterJourney, type FramedSupporter } from './SupporterJourney.tsx'
import { SupporterChatBadgeControls } from './SupporterChatBadgeControls.tsx'

/**
 * Supporter and Account, direction B "Your card" of the 2026-10-07 redesign:
 * your card (who you are, your membership, the crest ladder, and the one
 * action that matters now), the Your look studio (only you), Seen in chat
 * (public). The account has a page of its own.
 *
 * A Supporter's card wears what they have equipped; everyone else's wears the
 * sample. Since 27 Dec the page is one offer, one preview and one button: the
 * offer's words, then the pictures with the preview beside them. Nothing here
 * grants anything: membership comes from the worker's server-checked projection.
 *
 * `view` picks the half: `looks` is the Supporter tab, `account` the Account
 * tab (28 Dec). Both are framed in the Settings window over Twitch (board
 * supporter-door ★2A); Seen in chat stays on the StreamPulse page.
 */
export function SupporterAccountSection({ framed, view = 'looks' }: { framed?: FramedSupporter; view?: 'looks' | 'account' } = {}) {
  // Under the page's h1, or the window's h2.
  const Heading = framed ? 'h3' : 'h2'
  // `entitlement` is fresh, for the paid controls; `shown` is the last confirmed
  // membership on screen, which keeps the look through a failed refresh.
  const [entitlement, setEntitlement] = useState<SupporterEntitlement | null>(null)
  const [shown, setShown] = useState<SupporterEntitlement | null>(null)
  // The card's on-sale rule (checkout open to a Twitch account), which Your look follows too.
  const [onSale, setOnSale] = useState(false)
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
      {/* Framed, the offer's own heading (Make Pulse yours) is the page's; a Supporter's page is named. */}
      {view === 'account' ? <div className="pulse-sw-head"><div>
        <Heading className="pulse-sw-h">{t('Account')}</Heading>
        <p className="pulse-sw-intro">{t('Your StreamPulse sign-in. Everything on the panel works without one.')}</p>
      </div></div> : perks ? <div className="pulse-sw-head"><div><Heading className="pulse-sw-h">{t('Your look')}</Heading></div></div> : null}
      <SupporterJourney
        onEntitlement={setEntitlement}
        onShown={setShown}
        onSaleChange={setOnSale}
        look={{ finish: worn, paint: paint.style }}
        publicCard={framed ? undefined : link => <SupporterChatBadgeControls entitlement={entitlement} unavailable={unavailable} look={chatLook} link={link} />}
        framed={framed}
        // With no Account page, a connection made another way (the tester link) still has its card here.
        view={!ACCOUNT_PAGE && !framed ? undefined : view}
      >
        {(card, offerTrial) => <SupporterCosmeticControls entitlement={looksEntitlement} unavailable={unavailable} onSale={onSale} tenure={tenure} onSaved={savedCosmetics} card={card} offerTrial={offerTrial} />}
      </SupporterJourney>
    </div>
    </section>
  )
}
