/**
 * The Emotes page's two graphs: "Busiest this hour" (each emote's uses this hour against what its own pace
 * predicts) and "Rank through the day" (the eight most used in the last hour, ranked hour by hour), laid out
 * by hubV5EmoteGraphsModel from the emote map's own aggregates, and the view that draws them and ties them
 * to the map (onHint, onPick, hintId).
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HubActivityPoint, HubBucketEmote } from '../src/lib/publicHub'
import {
  BIG_NO_PACE, BUMP_SHORT, BUMP_TITLE, GRAPHS_NO_COUNTS, GRAPHS_UNAVAILABLE, HubV5EmoteGraphs, bigSub, bigTitle,
} from '../src/ui/components/hub/v5/HubV5EmoteGraphs'
import {
  BIG_ROWS, BIG_STAGGER_MS, BUMP_LINES, BUMP_ROWS, BUMP_STUB, bigLayout, bigStep, bumpBinStep, bumpBins, bumpLayout, bumpPaths, bumpRanks,
  bumpClockTicks, bumpReadout, nearestBump, type BigLayout, type BumpPoint,
} from '../src/ui/components/hub/v5/hubV5EmoteGraphsModel'
import { PACE_HEAT_MIN_USES, emoteMapData, type HubEmoteMapData } from '../src/ui/components/hub/v5/hubV5EmoteMapModel'

it('steps back from 03:00 to 01:00 in New York across spring-forward', () => {
  const tz = process.env.TZ
  try {
    process.env.TZ = 'America/New_York'
    const start = Date.UTC(2026, 2, 8, 6)
    const end = Date.UTC(2026, 2, 8, 7)
    expect([new Date(start).getHours(), new Date(end).getHours()]).toEqual([1, 3])
    expect(bumpClockTicks(start, end, 0, 300).map(tick => tick.at)).toEqual([0, 300])
  } finally {
    if (tz === undefined) delete process.env.TZ
    else process.env.TZ = tz
  }
})

const SLOT = 6 * 60_000
const T0 = Date.UTC(2026, 11, 10, 0, 0)
const PIC = 'https://cdn.7tv.app/emote/01HXYZ/1x.webp'

type Plan = { name: string; provider?: string; url?: string; before: number; hour: number }

/** `buckets` closed 6-minute intervals, the last 10 of them the last hour: each emote's count per interval before and in it. */
function points(plans: readonly Plan[], buckets = 40): HubActivityPoint[] {
  return Array.from({ length: buckets }, (_, i) => {
    const inHour = i >= buckets - 10
    const topEmotes: HubBucketEmote[] = plans
      .map((p) => ({ name: p.name, provider: p.provider ?? 'seventv', imageUrl: p.url ?? PIC, count: inHour ? p.hour : p.before }))
      .filter((e) => e.count > 0)
    return { t: T0 + i * SLOT, chat: 100, seventv: 10, viewers: 1000, bucketComplete: true, topEmotes }
  })
}
const data = (plans: readonly Plan[], buckets?: number) => emoteMapData(points(plans, buckets), 6)!
const idOf = (d: HubEmoteMapData, name: string) => d.emotes.find((a) => a.e.name === name)!.id
const rowOf = (l: BigLayout, name: string) => l.rows.find((r) => r.a.e.name === name)!

// In 40 six-minute intervals, the last 10 the hour: Rising 300 uses this hour where its pace predicts 150,
// Flat 100 and 100, Cooling 50 and 162.5, Huge 600 and 600.
const MIX: Plan[] = [
  { name: 'Rising', before: 10, hour: 30 },
  { name: 'Flat', before: 10, hour: 10 },
  { name: 'Cooling', before: 20, hour: 5 },
  { name: 'Huge', provider: 'twitch', before: 60, hour: 60 },
]

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('bigLayout (Busiest this hour)', () => {
  it('draws the ten with the most uses this hour or the most their pace predicts, most used this hour first', () => {
    const plans: Plan[] = Array.from({ length: 14 }, (_, i) => ({ name: `E${i}`, before: 10 + i, hour: 10 + i }))
    // a big emote that cooled: 30 uses this hour where its pace predicts 757.5, so it stays in view
    plans.push({ name: 'Cooled', before: 100, hour: 3 })
    // in no top 10 this hour: under each interval's 10th place it is not counted, so it is left out
    plans.push({ name: 'Gone', before: 50, hour: 0 })
    // under the map's heat floor either way
    plans.push({ name: 'Tiny', before: 0.5, hour: 0.5 })
    const l = bigLayout(data(plans))
    expect(PACE_HEAT_MIN_USES).toBe(30)
    expect(l.paceOk).toBe(true)
    expect(l.eligible).toBe(15)
    expect(l.rows).toHaveLength(BIG_ROWS)
    const names = l.rows.map((r) => r.a.e.name)
    expect(names).toEqual(['E13', 'E12', 'E11', 'E10', 'E9', 'E8', 'E7', 'E6', 'E5', 'Cooled'])
    // its mark runs far past the rest: drawn to the end with a break, and only it
    expect(l.rows.filter((r) => r.cut).map((r) => r.a.e.name)).toEqual(['Cooled'])
    expect(rowOf(l, 'Cooled').u).toBe(1)
    expect(rowOf(l, 'E13').w).toBeLessThan(1)
    // the bars grow top to bottom
    expect([l.rows[0]!.delay, l.rows[l.rows.length - 1]!.delay]).toEqual([0, BIG_STAGGER_MS])
  })

  it('puts each bar at its uses this hour and its mark at what its own pace predicts, on one scale', () => {
    const l = bigLayout(data(MIX))
    expect(l.rows.map((r) => r.a.e.name)).toEqual(['Huge', 'Rising', 'Flat', 'Cooling'])
    expect([rowOf(l, 'Huge').w, rowOf(l, 'Huge').u]).toEqual([1, 1])
    const rising = rowOf(l, 'Rising')
    expect([rising.uses, rising.pace, rising.w, rising.u, rising.change.dir]).toEqual([300, 150, 0.5, 0.25, 'up'])
    const cooling = rowOf(l, 'Cooling')
    expect(cooling.change.dir).toBe('dn')
    expect(cooling.w).toBeLessThan(cooling.u!)
    const flat = rowOf(l, 'Flat')
    expect(flat.change.dir).toBe('fl')
    expect(flat.w).toBeCloseTo(flat.u!)
    expect(l.rows.some((r) => r.cut)).toBe(false)
    expect(rising.name).toBe('Rising, 7TV, 300 uses in the last hour; its own 4 h pace predicts 150, 100% above its 4 h pace. Shows it on the map.')
    expect(rowOf(l, 'Huge').name).toMatch(/^Huge, Twitch, 600 uses in the last hour; its own 4 h pace predicts 600, /)
  })

  it('marks a new emote’s pace at nothing, and says it is new', () => {
    const l = bigLayout(data([...MIX, { name: 'Fresh', before: 0, hour: 40 }]))
    const fresh = rowOf(l, 'Fresh')
    expect([fresh.pace, fresh.u]).toEqual([0, 0])
    expect(fresh.name).toBe('Fresh, 7TV, 400 uses in the last hour, new this hour: no top 10 before it. Shows it on the map.')
  })

  it('draws uses over the window and no marks while the window is only an hour long', () => {
    const d = data(MIX, 10)
    expect(d.paceOk).toBe(false)
    const l = bigLayout(d)
    expect(l.paceOk).toBe(false)
    // a 10-interval window is all hour: Flat's 100 uses top Cooling's 50
    expect(l.rows.map((r) => r.a.e.name)).toEqual(['Huge', 'Rising', 'Flat', 'Cooling'])
    for (const r of l.rows) {
      expect([r.pace, r.u]).toEqual([null, null])
      expect(r.name).toContain('its pace needs more than an hour of history')
    }
  })

  it('walks the rows with the arrow keys, Home and End', () => {
    const rows = bigLayout(data(MIX)).rows
    const ids = rows.map((r) => r.a.id)
    expect(bigStep(rows, ids[0]!, 'ArrowDown')).toBe(ids[1])
    expect(bigStep(rows, ids[0]!, 'ArrowUp')).toBe(ids[0])
    expect(bigStep(rows, ids[1]!, 'End')).toBe(ids[3])
    expect(bigStep(rows, ids[3]!, 'Home')).toBe(ids[0])
    expect(bigStep(rows, ids[3]!, 'ArrowDown')).toBe(ids[3])
    // from nowhere, the first
    expect(bigStep(rows, null, 'ArrowDown')).toBe(ids[1])
    expect(bigStep(rows, ids[0]!, 'x')).toBeNull()
    expect(bigStep([], null, 'ArrowDown')).toBeNull()
  })
})

describe('bump chart (Rank through the day)', () => {
  // A leads the first three hours, B takes over in the last; C and D trail
  const SWAP: Plan[] = [
    { name: 'A', before: 30, hour: 5 },
    { name: 'B', before: 10, hour: 40 },
    { name: 'C', before: 8, hour: 8 },
    { name: 'D', before: 6, hour: 6 },
  ]

  it('steps the window by the hour, the last step being the map’s last hour', () => {
    const d = data(SWAP)
    const { bins, binMinutes } = bumpBins(d)
    expect(binMinutes).toBe(60)
    expect(bins).toHaveLength(4)
    expect(bins[3]!.end).toBe(d.t1)
    expect(bins[3]!.start).toBe(d.hourFrom)
    expect(bins.every((b) => b.has)).toBe(true)
    const { top, ranks, counts } = bumpRanks(d, bins)
    expect(top.map((a) => a.e.name)).toEqual(['B', 'C', 'D', 'A'])
    for (const a of top) expect(counts.get(a.id)![3]).toBeCloseTo(a.c1h)
    expect(ranks.get(idOf(d, 'A'))).toEqual([1, 1, 1, 4])
    expect(ranks.get(idOf(d, 'B'))).toEqual([2, 2, 2, 1])
  })

  it('draws at most eight lines, labelled by rank, with what each did in words', () => {
    const plans: Plan[] = [...SWAP, ...Array.from({ length: 8 }, (_, i) => ({ name: `X${i}`, before: 1 + i / 10, hour: 1 + i / 10 }))]
    const d = data(plans)
    const l = bumpLayout(d, 600)!
    expect(l.lines).toHaveLength(BUMP_LINES)
    expect(l.lines.map((x) => x.now)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    // the ends sit one row apart: the names never collide
    for (let i = 1; i < l.lines.length; i += 1) expect(l.lines[i]!.endY - l.lines[i - 1]!.endY).toBeGreaterThanOrEqual(22)
    expect(l.lines[0]!.name).toMatch(/^B, 7TV, rank 1 in the last hour, up from 2 in the hour to .+\. Shows it on the map\.$/)
    expect(l.lines[3]!.name).toMatch(/^A, 7TV, rank 4 in the last hour, down from 1 in the hour to /)
    expect(l.yTicks.map((t) => t.label)).toEqual(['1', '5', '10', 'lower'])
    expect(bumpReadout(l, l.lines[0]!, 3)).toMatch(/^rank 1 · .+ · 400 uses$/)
  })

  it('breaks a line where the hub sent no lists, and steps over that hour', () => {
    const d = emoteMapData(points(SWAP).filter((_, i) => i < 10 || i >= 20), 6)!
    const l = bumpLayout(d, 600)!
    expect(l.bins.map((b) => b.has)).toEqual([true, false, true, true])
    const a = l.lines.find((x) => x.a.e.name === 'A')!
    expect(a.points[1]).toBeNull()
    // nothing crosses the hour without lists: one straight run from the hour after it
    const [p2, p3] = [a.points[2]!, a.points[3]!]
    expect(a.d).toBe(`M${p2.x.toFixed(1)},${p2.y.toFixed(1)}L${p3.x.toFixed(1)},${p3.y.toFixed(1)}`)
    expect(bumpBinStep(l, 2, -1)).toBe(0)
    expect(bumpBinStep(l, 0, -1)).toBe(0)
    expect(bumpReadout(l, a, 1)).toBe('')
  })

  it('needs two steps with lists', () => {
    expect(bumpLayout(data(SWAP, 10), 600)).toBeNull()
  })

  it('finds the line nearest the pointer at the nearest hour', () => {
    const l = bumpLayout(data(SWAP), 600)!
    const b = l.lines[0]!
    const p = b.points[3]!
    expect(nearestBump(l, p.x - 4, p.y + 3)).toEqual({ id: b.a.id, bin: 3 })
    expect(nearestBump(l, l.plot.r + 60, p.y)).toBeNull()
  })

  // Late is ranked 13th for three hours, then first: twelve others rank above it until the last hour
  const LATE: Plan[] = [
    ...Array.from({ length: 12 }, (_, i) => ({ name: `F${i}`, before: 10 + i, hour: 1 })),
    { name: 'Late', before: 2, hour: 100 },
  ]

  it('runs straight from hour to hour while a line ranks, and draws nothing along the floor', () => {
    const l = bumpLayout(data(LATE), 600)!
    const late = l.lines.find((x) => x.a.e.name === 'Late')!
    expect(late.now).toBe(1)
    expect(late.points.map((p) => p!.rank)).toEqual([13, 13, 13, 1])
    expect(late.points.map((p) => p!.low)).toEqual([true, true, true, false])
    expect(late.points[0]!.y).toBe(l.floorY)
    // floor to floor draws nothing; the climb from the floor into rank 1 is its one (faint, dashed) way in: a
    // stub that reaches BUMP_STUB of the way down from rank 1, not a stroke from the floor
    expect(late.d).toBe('')
    const [p2, p3] = [late.points[2]!, late.points[3]!]
    const sx = p3.x + (p2.x - p3.x) * BUMP_STUB
    const sy = p3.y + (p2.y - p3.y) * BUMP_STUB
    expect(late.edge).toBe(`M${sx.toFixed(1)},${sy.toFixed(1)}L${p3.x.toFixed(1)},${p3.y.toFixed(1)}`)
    // a line that stays in the ranks is one straight run, with no way in or out
    const top = l.lines.find((x) => x.a.e.name === 'F11')!
    expect(top.points.map((p) => p!.rank)).toEqual([1, 1, 1, 2])
    expect(top.d.match(/M/g)).toHaveLength(1)
    expect(top.d.match(/L/g)).toHaveLength(3)
    expect(top.edge).toBe('')
    for (const x of l.lines) expect(x.d).not.toMatch(/[CQS]/)
  })

  it('splits a line into its runs in the ranks and its ways in and out', () => {
    const at = (i: number, rank: number | null): BumpPoint => ({ x: i * 10, y: rank != null && rank <= BUMP_ROWS ? rank * 5 : 100, rank, count: 1, low: rank == null || rank > BUMP_ROWS })
    // ranked, leaves, stays out, comes back, ranked, a step without lists, ranked
    const { d, edge } = bumpPaths([at(0, 3), at(1, null), at(2, 14), at(3, 2), at(4, 4), null, at(6, 5)])
    expect(d).toBe('M30.0,10.0L40.0,20.0')
    // each way in or out is a stub from its ranked end, 30% of the way toward the floor
    expect(edge).toBe('M0.0,15.0L3.0,40.5M27.0,37.0L30.0,10.0')
  })

  it('points at the lines where they rank, never at the floor', () => {
    const l = bumpLayout(data(LATE), 600)!
    const late = l.lines.find((x) => x.a.e.name === 'Late')!
    expect(nearestBump(l, l.bins[0]!.x, l.floorY)).toBeNull()
    const p = late.points[3]!
    expect(nearestBump(l, p.x + 3, p.y - 2)).toEqual({ id: late.a.id, bin: 3 })
    // the readout and the keyboard still step through its hours on the floor
    expect(bumpReadout(l, late, 0)).toMatch(/^rank 13 · .+ · 20 uses$/)
  })
})

describe('HubV5EmoteGraphs', () => {
  const noop = () => {}
  const row = (container: HTMLElement, name: string) => [...container.querySelectorAll<HTMLButtonElement>('.hv5-eg-row')].find((b) => b.getAttribute('aria-label')!.startsWith(`${name},`))!

  it('holds the graphs’ height while loading, and says when there is nothing to draw', () => {
    const { container, rerender } = render(<HubV5EmoteGraphs data={null} loading onPick={noop} onHint={noop} />)
    expect(container.querySelectorAll('.hv5-eg-skel')).toHaveLength(2)
    expect(container.querySelector('section')!.getAttribute('aria-busy')).toBe('true')
    expect(screen.getByRole('heading', { name: 'Busiest this hour' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: BUMP_TITLE })).toBeTruthy()
    rerender(<HubV5EmoteGraphs data={null} unavailable onPick={noop} onHint={noop} />)
    expect(screen.getAllByText(GRAPHS_UNAVAILABLE)).toHaveLength(2)
    rerender(<HubV5EmoteGraphs data={null} onPick={noop} onHint={noop} />)
    expect(screen.getAllByText(GRAPHS_NO_COUNTS)).toHaveLength(2)
    // the day strip above already says counts are lower bounds: no footnote repeats it here
    expect(screen.queryByText(/lower bounds/)).toBeNull()
  })

  it('says what the bars are, and that pace and ranks need more than an hour of history', () => {
    const { container, rerender } = render(<HubV5EmoteGraphs data={data(MIX)} onPick={noop} onHint={noop} />)
    // "4 h" is held together by a no-break space, so it never splits across lines
    expect(bigSub('4 h', true)).toBe('Uses this hour, next to the usual hour (4\u00a0h average)')
    expect(container.querySelector('[data-graph="big"] .hv5-eg-sub')!.textContent).toBe(bigSub('4 h', true))
    expect(screen.getByRole('heading', { name: bigTitle(true) })).toBeTruthy()
    expect(screen.getByText('its usual hour')).toBeTruthy()
    rerender(<HubV5EmoteGraphs data={data(MIX, 10)} onPick={noop} onHint={noop} />)
    expect(screen.getByText(BIG_NO_PACE)).toBeTruthy()
    // no hour told apart: neither the title nor the line under it claims one
    expect(screen.getByRole('heading', { name: bigTitle(false) })).toBeTruthy()
    expect(container.querySelector('[data-graph="big"] .hv5-eg-sub')!.textContent).toMatch(/^Uses in the last /)
    expect(screen.getByText(BUMP_SHORT)).toBeTruthy()
  })

  it('names every row and line, and ties them to the map', () => {
    const d = data(MIX)
    const onHint = vi.fn()
    const onPick = vi.fn()
    const { container } = render(<HubV5EmoteGraphs data={d} onPick={onPick} onHint={onHint} />)
    const bar = screen.getByRole('button', { name: /^Rising, 7TV, 300 uses in the last hour; its own 4 h pace predicts 150, 100% above its 4 h pace\. Shows it on the map\.$/ })
    act(() => bar.focus())
    expect(onHint).toHaveBeenLastCalledWith(idOf(d, 'Rising'))
    expect(bar.getAttribute('data-lit')).toBe('true')
    expect(container.querySelector('.hv5-eg-ro-n')!.textContent).toBe('Rising7TV')
    expect(container.querySelector('.hv5-eg-ro-v')!.textContent).toBe('300 uses this hour · usually 150')
    act(() => bar.blur())
    expect(onHint).toHaveBeenLastCalledWith(null)
    fireEvent.click(bar)
    expect(onPick).toHaveBeenCalledWith({ name: 'Rising', id: idOf(d, 'Rising') })
    const line = screen.getByRole('button', { name: /^Huge, Twitch, rank 1 in the last hour, also 1 in the hour to / })
    fireEvent.click(line)
    expect(onPick).toHaveBeenLastCalledWith({ name: 'Huge', id: idOf(d, 'Huge') })
  })

  it('draws the stretch past the pace warm and a shortfall cool, in uses and the map’s chip', () => {
    const { container } = render(<HubV5EmoteGraphs data={data(MIX)} onPick={noop} onHint={noop} />)
    const rising = row(container, 'Rising')
    expect(rising.getAttribute('data-prov')).toBe('seventv')
    expect(row(container, 'Huge').getAttribute('data-prov')).toBe('twitch')
    expect((rising.querySelector('.hv5-eg-base') as HTMLElement).style.transform).toBe('scaleX(0.2500)')
    expect((rising.querySelector('.hv5-eg-up') as HTMLElement).style.transform).toBe('translateX(25.00%) scaleX(0.2500)')
    expect((rising.querySelector('.hv5-eg-dn') as HTMLElement).style.transform).toBe('translateX(50.00%) scaleX(0.0000)')
    expect((rising.querySelector('.hv5-eg-mk') as HTMLElement).style.transform).toBe('translateX(25.00%)')
    expect(rising.querySelector('.hv5-eg-rv')!.textContent).toBe('300')
    expect(rising.querySelector('.hv5-eg-pc')!.textContent).toBe('↗ +100%')
    const cooling = row(container, 'Cooling')
    expect((cooling.querySelector('.hv5-eg-up') as HTMLElement).style.transform).toMatch(/scaleX\(0\.0000\)$/)
    expect((cooling.querySelector('.hv5-eg-dn') as HTMLElement).style.transform).toBe('translateX(8.33%) scaleX(0.1875)')
    expect(cooling.querySelector('.hv5-eg-pc')!.getAttribute('data-dir')).toBe('dn')
    expect(container.querySelector('[data-cut]')).toBeNull()
  })

  it('shows each emote’s picture, and none without one or when it fails', () => {
    const d = data([...MIX, { name: 'Bare', before: 15, hour: 15, url: '' }, { name: 'Elsewhere', before: 15, hour: 15, url: 'https://example.com/elsewhere.png' }])
    const { container } = render(<HubV5EmoteGraphs data={d} onPick={noop} onHint={noop} />)
    const img = row(container, 'Rising').querySelector('img')!
    expect(img.getAttribute('src')).toBe(PIC)
    expect(img.getAttribute('alt')).toBe('')
    expect(row(container, 'Bare').querySelector('img')).toBeNull()
    expect(row(container, 'Elsewhere').querySelector('img')).toBeNull()
    fireEvent.error(img)
    expect(img.style.visibility).toBe('hidden')
  })

  it('keeps the hint in the readout’s cell while a row is named there, so the bars never move', () => {
    const { container, rerender } = render(<HubV5EmoteGraphs data={data(MIX)} onPick={noop} onHint={noop} />)
    const ro = container.querySelector('[data-graph="big"] .hv5-eg-ro')!
    const hint = ro.querySelector('.hv5-eg-ro-hint')!
    // one wording for a mouse, one for touch: the stylesheet shows the one that fits
    expect(hint.querySelector('.hv5-cm-hint-p')!.textContent).toBe('point at one to find it on the map')
    expect(hint.querySelector('.hv5-cm-hint-t')!.textContent).toBe('tap one to find it on the map')
    expect(hint.textContent).toMatch(/^4 emotes · /)
    expect(ro.hasAttribute('data-on')).toBe(false)
    act(() => container.querySelector<HTMLButtonElement>('.hv5-eg-row')!.focus())
    expect(ro.hasAttribute('data-on')).toBe(true)
    expect(ro.querySelector('.hv5-eg-ro-hint')).toBe(hint)
    expect(ro.querySelector('.hv5-eg-ro-on .hv5-eg-ro-n')).toBeTruthy()
    // more in the running than the rows hold: it says these are the biggest
    rerender(<HubV5EmoteGraphs data={data(Array.from({ length: 14 }, (_, i) => ({ name: `E${i}`, before: 10 + i, hour: 10 + i })))} onPick={noop} onHint={noop} />)
    expect(container.querySelector('[data-graph="big"] .hv5-eg-ro-hint')!.textContent).toMatch(new RegExp(`^The ${BIG_ROWS} biggest, this hour or usually · point at one`))
  })

  it('lights the row of the emote pointed at elsewhere', () => {
    const d = data(MIX)
    const { container, rerender } = render(<HubV5EmoteGraphs data={d} onPick={noop} onHint={noop} />)
    expect(container.querySelectorAll('[data-lit="true"]')).toHaveLength(0)
    rerender(<HubV5EmoteGraphs data={d} onPick={noop} onHint={noop} hintId={idOf(d, 'Flat')} />)
    const lit = [...container.querySelectorAll('button[data-lit="true"]')].map((b) => b.getAttribute('aria-label')!.split(',')[0])
    expect(lit).toEqual(['Flat', 'Flat'])
    expect(container.querySelectorAll('.hv5-eg-bars[data-lit], .hv5-eg-plot[data-lit]')).toHaveLength(2)
  })

  it('gives each graph one tab stop and walks it with the arrow keys', () => {
    const { container } = render(<HubV5EmoteGraphs data={data(MIX)} onPick={noop} onHint={noop} />)
    const rows = [...container.querySelectorAll<HTMLButtonElement>('.hv5-eg-row')]
    expect(rows.filter((b) => b.tabIndex === 0)).toHaveLength(1)
    // the stop starts on the most used this hour, the first row
    expect(rows.find((b) => b.tabIndex === 0)!.getAttribute('aria-label')).toMatch(/^Huge,/)
    act(() => rows[0]!.focus())
    fireEvent.keyDown(rows[0]!, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(rows[1])
    expect(rows[1]!.tabIndex).toBe(0)
    fireEvent.keyDown(rows[1]!, { key: 'End' })
    expect(document.activeElement).toBe(rows[3])

    const lines = [...container.querySelectorAll<HTMLButtonElement>('.hv5-eg-bl')]
    expect(lines.map((b) => b.textContent)).toEqual(['Huge', 'Rising', 'Flat', 'Cooling'])
    expect(lines.filter((b) => b.tabIndex === 0)).toHaveLength(1)
    act(() => lines[0]!.focus())
    fireEvent.keyDown(lines[0]!, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(lines[1])
    fireEvent.keyDown(lines[1]!, { key: 'ArrowLeft' })
    expect(container.querySelector('[aria-live="polite"]')!.textContent).toMatch(/^Rising: rank \d+ · .+ · [\d,]+ uses$/)
  })

  it('waits for the first view to grow the bars and draw the lines, and skips the entrance with reduced motion', () => {
    const d = data(MIX)
    const drawn = (root: HTMLElement) => [...root.querySelectorAll('.hv5-eg-bars, .hv5-eg-plot')].map((p) => p.getAttribute('data-enter'))
    const { container, unmount } = render(<HubV5EmoteGraphs data={d} onPick={noop} onHint={noop} />)
    expect(drawn(container)).toEqual(['wait', 'wait'])
    unmount()

    class SeenAtOnce {
      constructor(private cb: IntersectionObserverCallback) {}
      observe(el: Element) { this.cb([{ isIntersecting: true, target: el } as IntersectionObserverEntry], this as unknown as IntersectionObserver) }
      unobserve() {}
      disconnect() {}
      takeRecords() { return [] }
    }
    vi.stubGlobal('IntersectionObserver', SeenAtOnce)
    const seen = render(<HubV5EmoteGraphs data={d} onPick={noop} onHint={noop} />)
    expect(drawn(seen.container)).toEqual(['run', 'run'])
    seen.unmount()

    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q.includes('reduce'), media: q, onchange: null,
      addListener: noop, removeListener: noop, addEventListener: noop, removeEventListener: noop, dispatchEvent: () => false,
    }))
    const calm = render(<HubV5EmoteGraphs data={d} onPick={noop} onHint={noop} />)
    expect(drawn(calm.container)).toEqual(['done', 'done'])
  })
})
