import { t } from '../ui/uiText.ts'
import { useId, type CSSProperties, type ReactNode } from 'react'
import type { SupporterStatus } from '../shared/supporterAccount.ts'
import type { SupporterPaintStyle, SupporterTenure } from '../shared/supporterPaint.ts'
import { CrestIcon } from '../ui/CrestIcon.tsx'
import { PeakMark } from '../ui/PeakMark.tsx'
import type { SupporterFinishId } from '../ui/supporterFinish.ts'

/**
 * Who the card is about. It shows only an identity that really exists: today
 * that is the StreamPulse account this extension is connected to (masked the
 * way streampulse.stream shows it), or nobody. While the account state is still
 * loading or could not be read, the card is `unknown`: it claims neither an
 * account nor its absence. With Continue with Twitch compiled on
 * (`TWITCH_SIGNIN_STAGE` tester or public), the `twitch` kind carries the
 * display-only profile that sign-in returns for this browser session; it is
 * never stored by StreamPulse. After a browser restart that profile is gone
 * and the kind stays `twitch` with no name.
 */
export type CardIdentity =
  | { kind: 'none'; connection?: 'installation' }
  | { kind: 'unknown'; reason: 'checking' | 'unavailable' }
  | { kind: 'pulse'; reference?: string; connection?: 'installation' }
  | { kind: 'twitch'; displayName?: string; picture?: string }

/**
 * What the card can say about membership: the server's status, or `checking`
 * before it arrives and `unknown` when it could not be read. Those two claim
 * neither membership nor its absence.
 */
export type CardStatus = SupporterStatus | 'checking' | 'unknown'

/** The membership the card states. */
export interface CardMembership {
  status: CardStatus
  months: number
  tenure: SupporterTenure
}

/** How a member's header is painted. Everyone else sees the plain sample. */
export interface CardLook {
  finish: SupporterFinishId | null
  paint: SupporterPaintStyle
  /** Supporter perks are on: the header title wears the paint. */
  perks: boolean
}

/**
 * The banner is the sample (A, 1 Dec): Your look draws the wallpaper being
 * tried behind the whole banner (`art`) and the small panel in the look being
 * tried at its right (`panel`); `style` carries the card shade.
 */
export interface CardStage {
  art: ReactNode
  panel: ReactNode
  style?: CSSProperties
  /** A wallpaper is behind the banner. */
  wallpaper?: string
  /** The banner's one button while Supporter isn't on sale: Try the looks, or Pick your look during early access. */
  cta?: ReactNode
  /** Early access (supporterEarlyAccess.ts): every look is free here, so the pitch drops the Supporter-only line. */
  early?: boolean
  trial?: ReactNode
}

/** The banner's words for anyone who isn't a Supporter (A, 1 Dec), word for word from the board. */
export const STAGE_LEAD = {
  label: 'Supporter',
  title: 'Make Pulse yours',
  body: 'Wallpapers behind the panel, a painted header, and emote rain when chat spikes. Supporters keep them on Twitch.',
  /** During early access (supporter-lightbar §4, 9 Dec): the same, without the Supporter-only line. */
  earlyBody: 'Wallpapers behind the panel, a painted header, and emote rain when chat spikes.',
} as const

/** The sample header's second line, as the panel shows it during a stream. */
const SAMPLE_LIVE_LINE = 'Live for 2 h 14 min'

const isSupporter = (status: CardStatus) => status === 'active' || status === 'grace'

/**
 * The Account & Supporter page's lead: one banner across the column (S1,
 * 29 Nov). A member reads who they are and how long they've stayed; `children`
 * is the membership journey's foot: the price and one button, a member's look
 * and billing, or a state that needs words. With Your look (`stage`, A, 1 Dec)
 * the banner is the sample: the wallpaper being tried behind it, the small
 * panel in the look being tried at its right, and for anyone who isn't a
 * Supporter the words Make Pulse yours. Without it, the Supporter header at
 * panel width with the panel title. Neither draws a line of light: Aron took
 * it off the card on 9 Dec ("looks tacky").
 *
 * The card is a section headed by an h3 (Make Pulse yours, or a visually
 * hidden one), so heading navigation stops here between the page's h2 and Looks.
 */
export function SupporterCard({ identity, membership, look, title, stage, children }: {
  identity: CardIdentity
  membership: CardMembership
  look: CardLook
  /** The panel title the header shows: the one set in settings, or StreamPulse. */
  title: string
  stage?: CardStage
  children: ReactNode
}) {
  const { status } = membership
  const member = isSupporter(status)
  const headingId = useId()
  // A member's header wears their paint; the sample stays in the accent violet.
  const finish = member && look.perks ? look.finish : null
  // The pitch is for anyone who isn't a Supporter, once their status is known (A, 1 Dec).
  const lead = stage !== undefined && !member && status !== 'checking'
  return (
    <section className="pulse-supporter-card" aria-labelledby={headingId} data-supporter-card={member ? 'member' : 'offer'} data-supporter-wallpaper={stage?.wallpaper} style={stage?.style}>
      {lead ? null : <h3 id={headingId} className="pulse-visually-hidden">Your Supporter card</h3>}
      {stage?.art ? <div className="pulse-supporter-stage-art">{stage.art}</div> : null}
      <div className="pulse-supporter-card-body">
        {lead ? <>
          <span className="pulse-supporter-stage-label">{t(STAGE_LEAD.label)}</span>
          <h3 id={headingId} className="pulse-supporter-stage-title">{t(STAGE_LEAD.title)}</h3>
          <p className="pulse-supporter-stage-lead">{t(stage?.early || stage?.trial ? STAGE_LEAD.earlyBody : STAGE_LEAD.body)}</p>
        </> : null}
        {member ? <div className="pulse-supporter-card-who">
          <CardAvatar identity={identity} />
          <div>
            <strong data-identity={identity.kind}>{cardName(identity)}</strong>
            <span><CrestIcon />{tenureLine(membership.months)}</span>
          </div>
        </div> : null}
        {children}
      </div>
      <div className="pulse-supporter-stage-panel">
        {stage ? stage.panel : <div className="pulse-supporter-card-banner pulse-personal-panel">
          <div className="pulse-supporter-card-title">
            {finish
              ? <strong className="pulse-paint" data-finish={finish} data-wave={look.paint.wave} data-sheen={look.paint.sheen} data-text={title}>{title}</strong>
              : <strong>{title}</strong>}
            <span>{SAMPLE_LIVE_LINE}</span>
          </div>
          {/* A member's header is their own look, never a sample. */}
          {member ? null : <span className="pulse-supporter-card-sample">{t('Sample')}</span>}
        </div>}
      </div>
    </section>
  )
}

/** "Supporter for 9 months", from the periods the server counts; a first month reads as new. */
export function tenureLine(months: number): string {
  return months < 1 ? 'New Supporter' : `Supporter for ${months} ${months === 1 ? 'month' : 'months'}`
}

function cardName(identity: CardIdentity): string {
  return identity.kind === 'twitch' && identity.displayName ? identity.displayName : 'You'
}

/** The Supporter crest lives in src/ui/CrestIcon.tsx, shared with the panel's chip, the window and the popup. */
export { CrestIcon }

/** The avatar: the Twitch picture or initial, or the StreamPulse mark for an account with no name to show. */
function CardAvatar({ identity }: { identity: CardIdentity }) {
  return (
    <span className="pulse-supporter-card-avatar" data-identity={identity.kind} aria-hidden="true">
      {identity.kind !== 'twitch' || !identity.displayName
        ? <PeakMark size={20} strokeWidth={1.8} stroke="currentColor" />
        : identity.picture
          ? <img src={identity.picture} alt="" referrerPolicy="no-referrer" />
          : identity.displayName.charAt(0).toUpperCase()}
    </span>
  )
}
