import { useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import type { SupporterPaintStyle, SupporterTenure } from '../shared/supporterPaint.ts'
import type { PulseBannerPreference } from '../shared/storage.ts'
import { finishVars, TENURES, tenureIndex } from '../supporter/kit.ts'
import { LOOK_STYLES, lookStyleOf } from '../shared/supporterLook.ts'
import { wallpaperApi } from '../supporter/wallpaper/index.ts'
import { PulseBannerBackdrop } from '../ui/PulseBanner.tsx'
import { StreamPulseTitleBlock } from '../ui/StreamPulseTitleBlock.tsx'
import { SUPPORTER_FINISH_OPTIONS, type SupporterFinishId } from '../ui/supporterFinish.ts'

/**
 * The small panel's numbers (S1, 29 Nov), word for word from the board. They
 * are a sample, never a channel's real figures, and the panel says so.
 */
export const SAMPLE_PANEL = {
  emote: 'pulseHype',
  spike: 'leads a spike',
  when: '· now',
  metrics: [['Viewers', '29.9K'], ['Chat/min', '198'], ['Emotes/min', '185']],
} as const

/** One original Pulse stand-in face as an image, for the sample spike line and the replayed rain; none where canvas cannot draw. */
function useStandInFace(): string | undefined {
  return useMemo(() => {
    try {
      const url = wallpaperApi.standInSprites()[0]?.toDataURL('image/png')
      return typeof url === 'string' && url.startsWith('data:image/') ? url : undefined
    } catch {
      return undefined
    }
  }, [])
}

/**
 * Your look's live preview, the small panel on the Supporter banner (A,
 * 1 Dec), so every choice shows at once: your Pulse panel's header in the look
 * being tried (paint, crest, motion and backdrop) and its sample numbers, with
 * a Sample chip, since the numbers are never a channel's. It has no spike
 * line: the real panel lost Latest spike in F1. The backdrop holds still;
 * Replay a spike, under the panel, plays one spike over the header, and with
 * reduced motion holds a still burst for two seconds. Beside it, `now` says
 * what the panel shows. Nothing unbuilt is shown: the preview draws with the
 * overlay's own paint, crest and backdrop.
 */
export function SupporterLookPreview({ finish, paint, tenure, banner, name, shown, now }: {
  finish: SupporterFinishId | null
  paint: SupporterPaintStyle
  tenure: SupporterTenure
  /** The backdrop behind your panel: being tried, the sample's, or a Supporter's own. */
  banner: PulseBannerPreference
  /** A starter's name, for the preview's description and caption; unset for a look of your own. */
  name?: string
  /** Whose look it wears: a Supporter's own, the sample, or one being tried; unset while membership is unknown. */
  shown?: 'own' | 'sample' | 'trying'
  /** What the panel shows (the wallpaper and the look), beside Replay a spike. */
  now?: ReactNode
}) {
  const stage = TENURES[tenureIndex(tenure)]
  const [replay, setReplay] = useState(0)
  const face = useStandInFace()
  const paintLabel = SUPPORTER_FINISH_OPTIONS.find(option => option.id === finish)?.label
  const style = lookStyleOf(banner.mode)
  const styleLabel = LOOK_STYLES.find(option => option.value === style)?.label
  const description = `Sample preview of ${name ? `the ${name} look` : 'this look'}: your Pulse panel title in ${paintLabel ? `${paintLabel} paint` : 'the default colour'}, ${styleLabel ? `the ${styleLabel} backdrop` : 'no backdrop'}, and your ${stage.title} crest`
  // A spike plays where the style answers one: Afterglow's line, or Emote rain's faces (only with a face to rain).
  const replays = banner.mode === 'afterglow' || (banner.mode === 'rain' && Boolean(face))
  // Light only: one spike plays in the header and no number changes.
  const replayButton = replays
    ? <button type="button" className="pulse-supporter-preview-replay" data-afterglow-replay aria-label="Replay a spike in the preview" onClick={() => setReplay(count => count + 1)}>
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M5 3.5v9l7.5-4.5z" fill="currentColor" /></svg>Replay a spike
    </button>
    : null
  return (
    <div className="pulse-supporter-preview" data-supporter-preview={shown ?? 'pending'} style={finishVars(finish) as CSSProperties}>
      <div className="pulse-supporter-sample" role="img" aria-label={description}>
        <div className="pulse-supporter-mini-head pulse-personal-panel" aria-hidden="true">
          <PulseBannerBackdrop value={banner} finish={finish} perks paused replay={replay} celebrate={banner.mode === 'rain' && face ? { emote: SAMPLE_PANEL.emote, kind: 'rain', src: face } : undefined} />
          <div className="pulse-supporter-sample-head">
            <StreamPulseTitleBlock finish={finish} tenure={tenure} paint={paint} statusLabel="Live" statusTone="live" />
            <span className="pulse-supporter-preview-state">Sample</span>
          </div>
        </div>
        <dl className="pulse-supporter-sample-metrics" aria-hidden="true">
          {SAMPLE_PANEL.metrics.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
      </div>
      {replayButton || now ? <div className="pulse-supporter-preview-foot">{replayButton}{now}</div> : null}
    </div>
  )
}
