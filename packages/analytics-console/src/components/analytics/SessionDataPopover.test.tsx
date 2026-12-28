import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { AnalyticsStreamDetail } from '../../apiTypes.ts'
import { SessionDataPopover } from './SessionDataPopover.tsx'

afterEach(cleanup)

const detail = { state: 'historical', stream: { streamId: '1', login: 'harborlight' }, rollups: [], topEmotes: [] } as unknown as AnalyticsStreamDetail
function Page() {
  const [open, setOpen] = useState(false)
  return <>
    <SessionDataPopover open={open} onOpenChange={setOpen} detail={detail}><p>Chat coverage</p></SessionDataPopover>
    <button onClick={() => setOpen(true)}>A sync starts</button>
  </>
}

describe('the Data box', () => {
  it('opens from the button with focus inside, and Escape gives focus back', () => {
    render(<Page />)
    const button = screen.getByRole('button', { name: /^Data: / })
    expect(button.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(button)
    const box = screen.getByRole('dialog', { name: 'How this stream was measured' })
    expect(box.textContent).toContain('Chat coverage')
    expect(button.getAttribute('aria-controls')).toBe(box.id)
    expect(document.activeElement).toBe(box)
    fireEvent.keyDown(box, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(button)
  })

  it('leaves focus alone when the page opens it', () => {
    render(<Page />)
    const other = screen.getByText('A sync starts')
    other.focus()
    fireEvent.click(other)
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(document.activeElement).toBe(other)
  })
})
