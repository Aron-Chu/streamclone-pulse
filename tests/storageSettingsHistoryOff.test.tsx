import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { StorageSettings } from '../src/ui/library/LibraryWorkspace.tsx'
import type { LibrarySnapshot } from '../src/ui/library/model.ts'

const noop = () => {}
const snapshot = (captureHistory: boolean) => ({
  moments: [], collections: [], preferences: { captureHistory, retentionDays: 30 }, membership: 'free',
  storage: { usedBytes: 0, limitBytes: 25 * 1048576, persistence: 'unknown' }, sync: { kind: 'local' },
}) as unknown as LibrarySnapshot
const label = (html: string) => html.match(/<label for="[^"]+-retention">(.*?)<\/label>/)?.[1]

describe('My Moments history on the StreamPulse page', () => {
  it('says beside "Keep history for" that History is off, and keeps the choice: a shorter keep still trims what is kept', () => {
    const off = renderToStaticMarkup(<StorageSettings snapshot={snapshot(false)} busy={false} onChange={noop} onExport={noop} onClear={noop} />)
    expect(label(off)).toBe('Keep history for · <span class="pulse-settings-choice-name">History is off</span>')
    // The select's own name says it too: a screen reader hears that, not the label.
    expect(off).toContain('aria-label="Keep history for, History is off"')
    expect(off).not.toMatch(/aria-label="Keep history for[^"]*"[^>]* disabled/)
    const on = renderToStaticMarkup(<StorageSettings snapshot={snapshot(true)} busy={false} onChange={noop} onExport={noop} onClear={noop} />)
    expect(label(on)).toBe('Keep history for')
    expect(on).toContain('aria-label="Keep history for"')
  })
})
