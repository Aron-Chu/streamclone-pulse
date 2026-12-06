import type { Page } from '@playwright/test'

export interface ProbeResult {
  wraps: Array<{ el: string; width: number; parentWidth: number; lines: Array<{ items: string[]; used: number; free: number }>; earlyBreak: boolean; orphan: boolean }>
  heights: Array<{ el: string; items: Array<{ label: string; h: number; top: number }> }>
  truncated: Array<{ el: string; text: string; client: number; scroll: number; parentFree: number }>
  overflow: Array<{ el: string; right: number; bound: number }>
  overlaps: Array<{ a: string; b: string; area: number }>
}

/**
 * Layout probe run in the page. `hostSelector` picks a shadow host (open in
 * the dev build) or `null` for the document. `scopeSelector` narrows to one
 * subtree. Everything is measured from live rects; nothing is changed.
 */
export async function probeLayout(page: Page, opts: { hostSelector?: string | null; scopeSelector?: string; boundSelector?: string } = {}): Promise<ProbeResult> {
  return page.evaluate(({ hostSelector, scopeSelector, boundSelector }) => {
    const rootNode: Document | ShadowRoot = hostSelector ? (document.querySelector(hostSelector)?.shadowRoot ?? document) : document
    const scope: Element | null = scopeSelector ? rootNode.querySelector(scopeSelector) : (rootNode instanceof Document ? rootNode.body : (rootNode.firstElementChild?.parentNode as ShadowRoot)?.host ?? null)
    const all: Element[] = scopeSelector ? (scope ? [scope, ...scope.querySelectorAll('*')] : []) : [...rootNode.querySelectorAll('*')]
    const boundEl = boundSelector ? rootNode.querySelector(boundSelector) : null
    const bound = boundEl ? boundEl.getBoundingClientRect().right : innerWidth
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect()
      if (r.width < 1 || r.height < 1) return false
      const s = getComputedStyle(el)
      if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) === 0) return false
      // inside a closed <details> (its content is laid out but not painted) or a hidden ancestor
      const closed = el.closest('details:not([open])')
      if (closed && !el.closest('summary') && el !== closed) return false
      if (r.width <= 1 || r.height <= 1) return false
      for (let n: Element | null = el; n; n = n.parentElement) { const st = getComputedStyle(n); if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) return false }
      return true
    }
    const label = (el: Element) => {
      const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 3).join('.') : ''
      const aria = el.getAttribute('aria-label')
      const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 28)
      return `${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}${aria ? `[${aria.slice(0, 32)}]` : text ? `“${text}”` : ''}`
    }
    const out = { wraps: [] as any[], heights: [] as any[], truncated: [] as any[], overflow: [] as any[], overlaps: [] as any[] }
    for (const el of all) {
      if (!(el instanceof HTMLElement) || !visible(el)) continue
      const s = getComputedStyle(el)
      const r = el.getBoundingClientRect()
      // 1. Flex rows that wrap
      if ((s.display === 'flex' || s.display === 'inline-flex') && s.flexDirection.startsWith('row') && s.flexWrap !== 'nowrap') {
        const kids = [...el.children].filter(k => visible(k) && getComputedStyle(k).position !== 'absolute' && getComputedStyle(k).position !== 'fixed')
        if (kids.length >= 2) {
          const lines: Element[][] = []
          for (const k of kids) {
            const top = k.getBoundingClientRect().top
            const line = lines.find(l => Math.abs(l[0].getBoundingClientRect().top - top) < 4)
            if (line) line.push(k); else lines.push([k])
          }
          if (lines.length > 1) {
            const pad = parseFloat(s.paddingLeft) + parseFloat(s.paddingRight)
            const inner = r.width - pad - parseFloat(s.borderLeftWidth) - parseFloat(s.borderRightWidth)
            const gap = parseFloat(s.columnGap) || 0
            const info = lines.map(l => {
              const used = l.reduce((sum, k) => sum + k.getBoundingClientRect().width, 0) + gap * (l.length - 1)
              return { items: l.map(label), used: Math.round(used), free: Math.round(inner - used) }
            })
            let earlyBreak = false
            for (let i = 0; i + 1 < lines.length; i++) {
              const nextFirst = lines[i + 1][0].getBoundingClientRect().width
              if (info[i].free >= nextFirst + gap + 1) earlyBreak = true
            }
            const orphan = info.some(l => l.items.length === 1) && lines.length > 1
            const parentWidth = el.parentElement ? Math.round(el.parentElement.getBoundingClientRect().width) : 0
            out.wraps.push({ el: label(el), width: Math.round(r.width), parentWidth, lines: info, earlyBreak, orphan })
          }
          // 2. Sibling controls with mismatched heights on one line
          for (const l of lines) {
            const ctrls = l.filter(k => k.matches('button, a, summary, [role="button"], select, input, details, .pulse-themed-select, label'))
            if (ctrls.length >= 2) {
              const hs = ctrls.map(k => { const b = k.getBoundingClientRect(); return { label: label(k), h: Math.round(b.height), top: Math.round(b.top), mid: b.top + b.height / 2 } })
              const maxH = Math.max(...hs.map(h => h.h)), minH = Math.min(...hs.map(h => h.h))
              const mids = hs.map(h => h.mid)
              if (maxH - minH > 2 || Math.max(...mids) - Math.min(...mids) > 2) out.heights.push({ el: label(el), items: hs.map(({ label, h, top }) => ({ label, h, top })) })
            }
          }
        }
      }
      // 3. Truncated / clipped text
      const ownText = [...el.childNodes].some(n => n.nodeType === Node.TEXT_NODE && n.textContent!.trim())
      if (ownText && el.scrollWidth > el.clientWidth + 1 && (s.overflowX === 'hidden' || s.overflowX === 'clip' || s.textOverflow === 'ellipsis')) {
        const p = el.parentElement
        let parentFree = 0
        if (p) { const pr = p.getBoundingClientRect(); const ps = getComputedStyle(p); parentFree = Math.round(pr.right - parseFloat(ps.paddingRight) - r.right) }
        out.truncated.push({ el: label(el), text: (el.textContent ?? '').trim().slice(0, 60), client: el.clientWidth, scroll: el.scrollWidth, parentFree })
      }
      // 4. Past the right bound
      if (r.right > bound + 1 && s.position !== 'fixed') {
        let clipped = false
        for (let n = el.parentElement; n; n = n.parentElement) { const ns = getComputedStyle(n); if ((ns.overflowX === 'hidden' || ns.overflowX === 'clip' || ns.overflowX === 'auto' || ns.overflowX === 'scroll') && n.getBoundingClientRect().right <= bound + 1) { clipped = true; break } }
        out.overflow.push({ el: label(el) + (clipped ? ' (clipped by ancestor)' : ''), right: Math.round(r.right), bound: Math.round(bound) })
      }
    }
    // 5. Overlapping controls / text leaves
    const leaves = all.filter(el => el instanceof HTMLElement && visible(el) && (el.matches('button, a, summary, input, select, [role="button"]') || ([...el.childNodes].some(n => n.nodeType === Node.TEXT_NODE && n.textContent!.trim()) && !el.querySelector('button, a'))))
    for (let i = 0; i < leaves.length; i++) for (let j = i + 1; j < leaves.length; j++) {
      const a = leaves[i], b = leaves[j]
      if (a.contains(b) || b.contains(a)) continue
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect()
      const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left), h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top)
      if (w > 2 && h > 2 && w * h > 12) out.overlaps.push({ a: label(a), b: label(b), area: Math.round(w * h) })
    }
    out.overflow = out.overflow.slice(0, 30)
    out.overlaps = out.overlaps.slice(0, 40)
    return out
  }, { hostSelector: opts.hostSelector ?? null, scopeSelector: opts.scopeSelector, boundSelector: opts.boundSelector })
}

/** Short text form for the log. */
export function summarize(r: ProbeResult): string {
  const lines: string[] = []
  for (const w of r.wraps) if (w.earlyBreak || w.orphan) lines.push(`WRAP${w.earlyBreak ? '(early)' : ''}${w.orphan ? '(orphan)' : ''} ${w.el} w=${w.width}/${w.parentWidth}: ` + w.lines.map(l => `[${l.items.join(' | ')}] free=${l.free}`).join(' / '))
  for (const h of r.heights) lines.push(`HEIGHT ${h.el}: ` + h.items.map(i => `${i.label} h=${i.h} top=${i.top}`).join(', '))
  for (const t of r.truncated) lines.push(`TRUNC ${t.el} “${t.text}” ${t.client}/${t.scroll} parentFree=${t.parentFree}`)
  for (const o of r.overflow) lines.push(`OVERFLOW ${o.el} right=${o.right} > ${o.bound}`)
  for (const o of r.overlaps) lines.push(`OVERLAP ${o.a} × ${o.b} area=${o.area}`)
  return lines.join('\n')
}
