import { reviewDestination } from '../shared/reviewDestination.ts'
import { ButtonIcon } from './ButtonIcon.tsx'
import { useFocusReturn } from './useFocusReturn.ts'
import { EXITING } from './useExitPresence.ts'

/** A one-time, nonblocking invitation. No sentiment question or rating incentive. `leaving`: it fades out after Dismiss. */
export function ReviewRequest({ onDismiss, leaving = false }: { onDismiss: () => void; leaving?: boolean }) {
  const href = reviewDestination()
  // Dismiss hands focus back to where it was when this appeared, not to the page.
  const [ref, back] = useFocusReturn<HTMLElement>()
  if (!href) return null
  return (
    <section ref={ref} className={`pulse-review-request${leaving ? ' pulse-exit' : ''}`} aria-label="Review StreamPulse" {...(leaving ? EXITING : null)}>
      <p>Your review helps other Twitch viewers discover StreamPulse.</p>
      <div className="pulse-review-actions">
        <a className="pulse-quiet-btn" href={href} target="_blank" rel="noopener noreferrer">Write a review<ButtonIcon to="away" /></a>
        <button type="button" onClick={() => { back(); onDismiss() }}>Dismiss</button>
      </div>
    </section>
  )
}
