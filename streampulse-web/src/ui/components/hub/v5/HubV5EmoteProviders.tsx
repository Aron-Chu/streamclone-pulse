/**
 * Providers, under Trending on the Emotes page: each provider's share of the
 * window's counted uses, and of the last hour's when the map has a pace
 * (hubV5EmoteProvidersModel), with the map's own marks (Twitch and 7TV a dot,
 * BTTV a ring round a dot, FFZ a square). A row is a switch for the map: it
 * shows that provider alone, and pressing it again shows them all, as the
 * map's own provider switch does. Its pressed state follows the map's switch.
 */
import { useMemo } from 'react'
import '../d3/hub-d3-tokens.css'
import './hub-v5-emotes-providers.css'
import type { EmoteField, HubEmoteMapData } from './hubV5EmoteMapModel'
import { PROVIDER_NOT_COUNTED, emoteProviderShares, type ProviderShare } from './hubV5EmoteProvidersModel'
import { formatHubInt } from './hubV5Model'

export const PROVIDERS_HEADING_ID = 'hv5-epv-h'
export const PROVIDERS_FOOT = 'Shares of counted uses. Pick one to show it alone on the map.'

/** What a row's button says to a screen reader (its visible parts are hidden from it). */
export function providerRowWords(row: ProviderShare, windowLabel: string): string {
  if (!row.n) return `${row.name}, no emote made a top 10 in the last ${windowLabel}`
  const hour = row.hourText === PROVIDER_NOT_COUNTED
    ? ', none in a top 10 in the last hour'
    : row.hourText ? `, ${row.hourText} of the last hour’s` : ''
  return `${row.name}, ${row.shareText} of counted uses in the last ${windowLabel}${hour}, ${formatHubInt(row.n)} ${row.n === 1 ? 'emote' : 'emotes'}`
}

export interface HubV5EmoteProvidersProps {
  /** The emote map's aggregates for the answer on screen; null while there is none. */
  data: HubEmoteMapData | null
  loading?: boolean
  /** The map's provider switch: every provider, or one alone. */
  provider: 'all' | EmoteField
  /** A row was pressed: set the map's switch to this. */
  onPick: (provider: 'all' | EmoteField) => void
}

export function HubV5EmoteProviders({ data, loading, provider, onPick }: HubV5EmoteProvidersProps) {
  const rows = useMemo(() => emoteProviderShares(data), [data])
  if (!data && !loading) return null
  if (data && !rows.length) return null
  const hour = rows.some((r) => r.hourText != null)
  const windowLabel = data?.windowLabel ?? '24 h'
  return (
    <section className="hv5-sec hv5-epv" aria-labelledby={PROVIDERS_HEADING_ID} aria-busy={loading || undefined} data-hour={hour || undefined} data-one={provider !== 'all' || undefined}>
      <div className="hv5-epv-head">
        <h2 id={PROVIDERS_HEADING_ID}>Providers</h2>
        {data ? (
          <span className="hv5-epv-cols" aria-hidden="true">
            <span>{windowLabel}</span>
            {hour ? <span>Last hour</span> : null}
          </span>
        ) : null}
      </div>
      {!data ? <div className="hv5-epv-skel" aria-hidden="true" /> : (
        <>
          {/* as the map's own provider switch: a group of toggles */}
          <div className="hv5-epv-list" role="group" aria-label="Show one provider on the map">
            {rows.map((row) => {
              const off = !row.n && provider !== row.field
              const pressed = provider === row.field
              const body = (
                <>
                  <span className="hv5-epv-nm" aria-hidden="true"><i />{row.name}</span>
                  <span className="hv5-epv-tr" aria-hidden="true"><span className="hv5-epv-fill" style={{ ['--w' as string]: row.uses > 0 ? Math.max(row.w, 0.012) : 0 }} /></span>
                  <span className="hv5-epv-v" aria-hidden="true">{row.shareText}</span>
                  {hour ? <span className="hv5-epv-v hv5-epv-hr" aria-hidden="true">{row.hourText ?? '–'}</span> : null}
                  <span className="hv5-vh">{providerRowWords(row, windowLabel)}</span>
                </>
              )
              // Other has no place on the map's switch: a plain row
              return row.field === 'other' ? <span key={row.field} className="hv5-epv-r" data-field={row.field}>{body}</span> : (
                <button
                  key={row.field}
                  type="button"
                  className="hv5-epv-r"
                  data-field={row.field}
                  aria-pressed={pressed}
                  aria-disabled={off || undefined}
                  onClick={() => { if (!off) onPick(pressed ? 'all' : row.field) }}
                >
                  {body}
                </button>
              )
            })}
          </div>
          <p className="hv5-epv-foot">{PROVIDERS_FOOT}</p>
        </>
      )}
    </section>
  )
}
