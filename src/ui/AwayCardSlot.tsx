import * as react from 'react'
import { useEffect, useState } from 'react'
import * as jsx from 'react/jsx-runtime'
import type { AwayCardProps, AwayCardView } from '../shared/awayCardContract.ts'
import { hostedChunkLoader } from './hostedChunk.ts'
import { momentReasonLabelStyle } from './momentReasonStyles.ts'
import { PulseEmoteImg } from './PulseEmoteImg.tsx'

/** content/away-card.js, asked for the first time the card shows. */
export const loadAwayCard = hostedChunkLoader(
  'AWAY_CARD_SCRIPT',
  () => globalThis.__pulseAwayCard,
  () => { globalThis.__pulseAwayCardHost ??= { react, jsx, emoteImg: PulseEmoteImg, reasonStyle: momentReasonLabelStyle } },
)

/** The While you were away card from its own script; nothing while it loads. A load that fails closes the note. */
export function AwayCardSlot({ onFail, ...props }: AwayCardProps & { onFail: () => void }) {
  const [View, setView] = useState<AwayCardView | null>(() => globalThis.__pulseAwayCard ?? null)
  useEffect(() => {
    if (View) return
    let on = true
    void loadAwayCard().then(view => {
      if (!on) return
      if (view) setView(() => view)
      else onFail()
    })
    return () => { on = false }
  }, [])
  return View ? <View {...props} /> : null
}
