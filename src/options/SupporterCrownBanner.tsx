import { useCallback, useEffect, useState } from 'react'
import { sendBackgroundMessage } from '../content/bridge.ts'
import { useSupporterAppearanceDetails } from '../ui/useSupporterAppearance.ts'
import { TWITCH_SIGNIN_STAGE, type TwitchSignInStage } from '../shared/twitchSignIn.ts'
import { SUPPORTER_PRICE_LINE, useCheckoutAvailability } from '../ui/supporterOffer.ts'
import { CrestIcon } from './SupporterCard.tsx'

/**
 * The full-settings Supporter ad. While sales are closed, or not known to be
 * open, it draws nothing: the rail's Account & Supporter item is the only way
 * in. Once the server confirms sales are open to this Twitch account and this
 * build has Twitch sign-in, it is one quiet row under the section's last card: the crest in the
 * accent, the name and the price. Original art only, and nothing moves. A
 * Supporter is not advertised to.
 *
 * It owns the settings page's membership check (the same worker reply the
 * overlay header uses) and reports whether perks are on, so the page's other
 * controls never start a second poll. Until a verified answer arrives it
 * reports undefined, so those controls wait instead of guessing.
 */
export function SupporterBanner({ onOpen, onPerks, twitchStage = TWITCH_SIGNIN_STAGE }: {
  onOpen: () => void
  onPerks?: (perks: boolean | undefined) => void
  /** Sign in with Twitch build stage; fixed at build time, a prop for tests only. */
  twitchStage?: TwitchSignInStage
}) {
  const [answered, setAnswered] = useState(false)
  const request = useCallback((held?: boolean) => sendBackgroundMessage(held ? { type: 'SUPPORTER_APPEARANCE', held: true } : { type: 'SUPPORTER_APPEARANCE' }).then(reply => {
    if (reply && 'type' in reply && reply.type === 'SUPPORTER_APPEARANCE' && !reply.unverified) setAnswered(true)
    return reply
  }), [])
  const appearance = useSupporterAppearanceDetails(request)
  const perks = appearance?.perks === true
  // An inherited verified appearance is an answer too.
  const known = answered || appearance !== null
  useEffect(() => { onPerks?.(known ? perks : undefined) }, [known, perks, onPerks])
  // Sales need Twitch sign-in, so a build without it never asks.
  const open = useCheckoutAvailability(twitchStage !== 'off') === 'open'
  if (!open || !known || perks) return null
  return (
    <button type="button" className="pulse-settings-supporter-row" data-settings-host-banner="supporter" onClick={onOpen}>
      <CrestIcon size={20} />
      <span><strong>Pulse Supporter</strong><small>{SUPPORTER_PRICE_LINE}</small></span>
      <span aria-hidden="true">→</span>
    </button>
  )
}
