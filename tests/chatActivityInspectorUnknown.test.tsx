import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ChatActivityInspector } from '../src/ui/ChatActivityInspector.tsx'

// Guardrail policy: a count the caller leaves out reads "—", a measured 0 reads 0.
function shown(counts: { chatCount?: number; emoteCount?: number }): string {
  return renderToStaticMarkup(
    <ChatActivityInspector
      open
      backendUrl="https://api.example.test"
      offsetSeconds={600}
      emotes={[]}
      onClear={() => {}}
      {...counts}
    />,
  ).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
}

describe('ChatActivityInspector figures', () => {
  it('shows measured zeros as 0', () => {
    expect(shown({ chatCount: 0, emoteCount: 0 })).toContain('0 chat/min · 0 emotes/min')
  })

  it('shows a dash for counts it was not given', () => {
    const text = shown({})
    expect(text).toContain('— chat/min · — emotes/min')
    expect(text).not.toContain('0 chat/min')
  })
})
