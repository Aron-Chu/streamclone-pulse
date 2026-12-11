/**
 * The Emotes page's Providers card: each provider's share of the window's emote
 * uses, from the emote map's own aggregates (hubV5EmoteMapModel), so it says
 * what the map's switch and legend say. With a pace (the map's paceOk), its
 * share of the last hour's uses too. Counts are sums of each interval's top 10,
 * so the shares are of counted uses.
 */
import { EMOTE_PROVIDERS, emoteFieldName, emoteSharePct, splitFieldOf, type EmoteField, type HubEmoteMapData } from './hubV5EmoteMapModel'

/**
 * A provider none of whose emotes made a top 10 (data audit C7, 11 Dec): its uses were not counted, which is not
 * the same as none used, so it reads as the map's Most used does for an emote with no top 10, a dash, never "0%".
 */
export const PROVIDER_NOT_COUNTED = '–'

export interface ProviderShare {
  field: EmoteField
  name: string
  /** Its emotes with uses in the window. */
  n: number
  /** Its counted uses over the window. */
  uses: number
  /** Its share of every counted use in the window, percent, and as the map writes it ("84%", "<0.1%", "–" for none counted). */
  share: number
  shareText: string
  /** Its share of the last hour's counted uses, as written; null with no pace or no uses this hour. */
  hourText: string | null
  /** Its share as a fraction, 0–1: its bar's length (the whole track is every counted use). */
  w: number
  /** Its share of the last hour's counted uses as a fraction, 0–1; null with no pace or no uses this hour. */
  hourW: number | null
}

/**
 * Twitch, 7TV, BTTV and FFZ, always in that order (as the map's switch), then Other only when it has uses.
 * Empty when the window has no counted uses.
 */
export function emoteProviderShares(data: Pick<HubEmoteMapData, 'emotes' | 'paceOk'> | null): ProviderShare[] {
  if (!data) return []
  const by = new Map<EmoteField, { n: number; uses: number; hour: number }>()
  let total = 0
  let hourTotal = 0
  for (const a of data.emotes) {
    if (!(a.c24 > 0)) continue
    const f = splitFieldOf(a.prov)
    const g = by.get(f) ?? { n: 0, uses: 0, hour: 0 }
    g.n += 1
    g.uses += a.c24
    g.hour += a.c1h
    by.set(f, g)
    total += a.c24
    hourTotal += a.c1h
  }
  if (!(total > 0)) return []
  const fields: EmoteField[] = [...EMOTE_PROVIDERS, ...(by.get('other')?.uses ? ['other' as const] : [])]
  return fields.map((field) => {
    const g = by.get(field) ?? { n: 0, uses: 0, hour: 0 }
    const share = (g.uses / total) * 100
    return {
      field,
      name: emoteFieldName(field, true),
      n: g.n,
      uses: g.uses,
      share,
      shareText: g.uses > 0 ? emoteSharePct(share) : PROVIDER_NOT_COUNTED,
      hourText: data.paceOk && hourTotal > 0 ? (g.hour > 0 ? emoteSharePct((g.hour / hourTotal) * 100) : PROVIDER_NOT_COUNTED) : null,
      w: g.uses / total,
      hourW: data.paceOk && hourTotal > 0 ? g.hour / hourTotal : null,
    }
  })
}
