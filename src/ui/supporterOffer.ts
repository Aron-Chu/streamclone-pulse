import { useEffect, useState } from 'react'
import { ACCOUNT_REVISION_KEY, SUPPORTER_REVISION_KEY, type SupporterEntitlement } from '../shared/supporterAccount.ts'
import { supporterCheckoutAvailability } from '../shared/supporterCheckoutAvailability.ts'

/** USD only at launch, matching the public /supporter page. Shared by the settings page's banner and the toolbar popup's row. */
export const SUPPORTER_PRICE_LINE = 'US$4.99 a month'
/** Early access's button and the popup row's line (board supporter-lightbar §4, 9 Dec). */
export const PICK_YOUR_LOOK = 'Pick your look'
/** The banner's line during early access, word for word from the board. */
export const EARLY_ACCESS_LINE = "Every look is free during early access. Supporter becomes paid later, and you'll hear it here first."

/**
 * Whether paid sign-ups are open, from the worker's entitlement read, read
 * again when the worker signals a new account. A membership change signal is
 * answered from the read the worker holds, since that read wrote it: a new
 * network read there would signal again whenever the server's answer moved.
 * An unknown or failed read is never open.
 */
export function useCheckoutAvailability(enabled: boolean): 'open' | 'closed' | 'unknown' {
  const [availability, setAvailability] = useState<'open' | 'closed' | 'unknown'>('unknown')
  useEffect(() => {
    if (!enabled) return
    let live = true
    let request = 0
    const read = (held = false) => {
      const id = ++request
      try {
        void Promise.resolve(chrome.runtime.sendMessage(held ? { type: 'SUPPORTER_ENTITLEMENT', held: true } : { type: 'SUPPORTER_ENTITLEMENT' })).then((reply: { type?: string; entitlement?: SupporterEntitlement } | undefined) => {
          const entitlement = reply?.type === 'SUPPORTER_ENTITLEMENT' ? reply.entitlement ?? null : null
          // As on the card, only a Twitch account is ever on sale.
          if (live && id === request) setAvailability(entitlement?.state === 'ready' && entitlement.accountKind !== 'twitch' ? 'closed' : supporterCheckoutAvailability(entitlement))
        }, () => { if (live && id === request) setAvailability('unknown') })
      } catch { if (live && id === request) setAvailability('unknown') }
    }
    const changed = (changes: Record<string, chrome.storage.StorageChange>, area?: string) => {
      if ((!area || area === 'local') && (ACCOUNT_REVISION_KEY in changes || SUPPORTER_REVISION_KEY in changes)) read(!(ACCOUNT_REVISION_KEY in changes))
    }
    read()
    const storage = globalThis.chrome?.storage?.onChanged
    storage?.addListener(changed)
    return () => { live = false; storage?.removeListener(changed) }
  }, [enabled])
  return availability
}
