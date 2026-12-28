/**
 * The session layout v2's "Data: Good": the Status tab's facts in a box under the button (approved mockup, 24 Dec),
 * since Top rated has the tab. A press moves focus into the box, and Escape or Tab gives it back to the button; a
 * box the page opens itself (a sync starting) leaves focus alone.
 */
import { useCallback, useEffect, useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { AnalyticsStreamDetail } from '../../apiTypes.ts'
import type { StreamSummaryMetrics } from '../../utils/streamQuality.ts'
import { DataQualityButton } from './ConsoleBits.tsx'
import { useAnchoredPop } from './SessionInfoToggletip.tsx'

export function SessionDataPopover({ open, onOpenChange, detail, summaryMetrics, pending, children }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  detail?: AnalyticsStreamDetail
  summaryMetrics?: StreamSummaryMetrics
  pending?: boolean
  children: ReactNode
}) {
  const buttonRef = useRef<HTMLButtonElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  const pressed = useRef(false)
  const id = useId()
  const shown = open && !pending
  const close = useCallback((restoreFocus: boolean) => {
    onOpenChange(false)
    if (restoreFocus) buttonRef.current?.focus()
  }, [onOpenChange])
  useAnchoredPop({ open: shown, close, buttonRef, popRef })
  useEffect(() => {
    if (shown && pressed.current) popRef.current?.focus({ preventScroll: true })
    pressed.current = false
  }, [shown])
  return (
    <>
      <DataQualityButton
        detail={detail}
        summaryMetrics={summaryMetrics}
        pending={pending}
        popover={{ open: shown, id, buttonRef }}
        onOpen={() => {
          pressed.current = !open
          onOpenChange(!open)
        }}
      />
      {shown && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={popRef}
              id={id}
              className="ssp-pop ssl-dp"
              role="dialog"
              aria-label="How this stream was measured"
              tabIndex={-1}
              data-session-data-pop
              // the box holds nothing to tab to: Tab goes on from the button
              onKeyDown={event => { if (event.key === 'Tab') close(true) }}
            >
              {children}
            </div>,
            document.body,
          )
        : null}
    </>
  )
}
