import type { OverlayPlacement } from '../shared/storage.ts'
import { PLACEMENT_OPTIONS } from './preferenceOptions.ts'

/**
 * The placement cards (board settings-motion): a small drawing of the Twitch
 * page, the name, and a tick that draws on the chosen one. All settings and
 * the Settings window both show these, so the two read as one control. The CSS is
 * shared through theme.ts.
 */
const MINI_POSITION: Record<OverlayPlacement, string> = { sidebar: 'in', right: 'fr', bottom: 'fb', hidden: 'off' }

/** A small drawing of the Twitch page: video, chat, and the panel where this placement puts it. */
export function PlacementMini({ placement }: { placement: OverlayPlacement }) {
  return (
    <span className="pulse-placement-mini" data-mini={MINI_POSITION[placement]} aria-hidden="true">
      <span className="pulse-placement-mini-video" />
      <span className="pulse-placement-mini-chat" />
      <span className="pulse-placement-mini-panel" />
    </span>
  )
}

/** The tick on a picked picture. */
export const PickedTick = () => <svg className="pulse-placement-tick" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M3 8.5l3.2 3.2L13 4.8" /></svg>

/** The placement options with their drawings, for ChoicePicker's detailed variant. Built once. */
export const PLACEMENT_CHOICES = PLACEMENT_OPTIONS.map(option => ({
  ...option,
  icon: <>
    <PlacementMini placement={option.value} />
    <PickedTick />
  </>,
}))
