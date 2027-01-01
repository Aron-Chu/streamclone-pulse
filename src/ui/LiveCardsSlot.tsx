import * as react from 'react'
import { useEffect, useState } from 'react'
import * as jsx from 'react/jsx-runtime'
import { sendBackgroundMessage } from '../content/bridge.ts'
import { subscribeChatSeconds } from '../content/chatSpeed.ts'
import { getPrimaryVideo } from '../content/twitch.ts'
import type { LiveCardsProps, LiveCardsViews } from '../shared/liveCardsContract.ts'
import { CollapsedPill } from './CollapsedPill.tsx'
import { hostedChunkLoader } from './hostedChunk.ts'
import type { MiniDockProps } from './MiniDock.tsx'
import { momentReasonLabelStyle } from './momentReasonStyles.ts'
import { PulseEmoteImg } from './PulseEmoteImg.tsx'
import { t, uiLanguage } from './uiText.ts'

const registered = (): LiveCardsViews | undefined => typeof globalThis.__pulseLiveCards?.LiveCards === 'function' ? globalThis.__pulseLiveCards : undefined

/** content/live-cards.js (src/shared/liveCardsContract.ts). */
export const loadLiveCards = hostedChunkLoader('LIVE_CARDS_SCRIPT', registered, () => {
  globalThis.__pulseLiveCardsHost ??= { react, jsx, t, uiLanguage, send: sendBackgroundMessage, seconds: subscribeChatSeconds, getPrimaryVideo, emoteImg: PulseEmoteImg, reasonStyle: momentReasonLabelStyle }
})

/** The script's views; undefined while it loads, null when it can't. */
function useViews(): LiveCardsViews | null | undefined {
  const [views, setViews] = useState<LiveCardsViews | null | undefined>(registered)
  useEffect(() => {
    if (views) return
    let on = true
    void loadLiveCards().then(next => { if (on) setViews(next) })
    return () => { on = false }
  }, [])
  return views
}

export function LiveCardsSlot(props: LiveCardsProps) {
  const View = useViews()?.LiveCards
  return View ? <View {...props} /> : null
}

/** Catch up on the player. Beside the panel, not in it, so it is offered while the panel is on Chat too. */
export function PlayerCatchUpSlot(props: LiveCardsProps) {
  const View = useViews()?.PlayerCatchUp
  return View ? <View {...props} /> : null
}

/** The Mini dock. When its script can't load, the small Pulse button stands in, so the panel can always be opened. */
export function MiniDockSlot(props: MiniDockProps) {
  const views = useViews()
  if (views) return <views.MiniDock {...props} />
  return views === null ? <CollapsedPill tracking={props.tracking} sidebarFill={props.sidebarFill} onOpen={props.onExpand} newCount={props.newCount} /> : null
}
