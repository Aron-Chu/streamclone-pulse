import { RotateCcw, RefreshCw } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { RankedDiscovery } from '../../../lib/discoveryCatalogue'
import { MomentCategoryBrowser } from './MomentCategoryBrowser'
import { MomentSelect } from './MomentSelect'
import { useCreatorDraft } from './useCreatorDraft'

export function RankedExploreControls({ params, indexedRetentionStart, certifiedThroughExclusive, retentionCheckedAt, data, loading, retained, error, invalid, notDeployed = false, version = 1, onChange, onReset, onRefresh }: {
  params: URLSearchParams; now: Date; indexedRetentionStart?: string; certifiedThroughExclusive?: string; retentionCheckedAt?: string; data?: RankedDiscovery; loading: boolean; retained: boolean; error: string; invalid: boolean;
  /** The server has no ranked route at all (404); a temporary outage keeps the filters. */
  notDeployed?: boolean;
  /** The contract the server speaks: 2 reads the moment archive, whose game filter is a category id. */
  version?: 1 | 2;
  onChange: (values: Record<string, string | null>, options?: { replace?: boolean }) => void; onReset: () => void; onRefresh: () => void;
}) {
  const creator = useCreatorDraft(params.get('creator') || '', login => onChange({ creator: login || null }, { replace: true }))
  const latestDay = certifiedThroughExclusive ? new Date(Date.parse(certifiedThroughExclusive) - 86_400_000).toISOString().slice(0, 10) : ''
  const period = params.get('period') || 'latest'
  const archive = version === 2
  const selected = archive ? params.get('categoryId') || '' : params.get('categoryMissing') === 'true' ? '__unknown__' : params.get('category') || ''
  const datesLabel = archive ? 'Archive' : 'Days on hand'
  const checkedAt = (retentionCheckedAt || data?.asOf || '').replace('T', ' ').slice(0, 16)
  // On a server without ranked Explore, filters cannot change anything; keep only the retry.
  const unavailable = notDeployed && !data && !indexedRetentionStart && !loading && !invalid
  return <section className="moments-explore" aria-label="Explore filters">
    <div className="moments-explore-toolbar">
      {unavailable ? null : <><div className="moments-filter-field"><span>Period</span><MomentSelect aria-label="Period" value={period} onValueChange={value => onChange({ period: value, from: value === 'custom' ? latestDay : null, to: value === 'custom' ? latestDay : null })}>
        <option value="latest">Latest full day</option><option value="last7">Last 7 full days</option><option value="custom">Pick dates</option>
        {!['latest', 'last7', 'custom'].includes(period) ? <option value={period} disabled>A period this page can’t show</option> : null}
      </MomentSelect></div>
      {period === 'custom' ? <><label>From (UTC)<input aria-label="From (UTC)" type="date" min={indexedRetentionStart} max={latestDay} value={params.get('from') || ''} onChange={e => onChange({ from: e.target.value })} /></label>
        <label>Through (UTC, inclusive)<input aria-label="Through (UTC, inclusive)" type="date" min={indexedRetentionStart} max={latestDay} value={params.get('to') || ''} onChange={e => onChange({ to: e.target.value })} /></label></> : null}
      <label>Creator<input aria-label="Exact creator login" type="search" maxLength={25} {...creator} placeholder="All creators" /></label>
      <span className="moments-muted moments-explore-sort">Busiest chat first</span>
      <button type="button" onClick={onReset}><RotateCcw size={16} aria-hidden="true" />Reset Explore</button></>}
      <button type="button" data-keeps-selection disabled={loading || invalid} onClick={onRefresh}><RefreshCw size={16} aria-hidden="true" />Reload</button>
    </div>
    {data ? <p className="moments-muted" role="status">{retained ? 'Still showing the last answer' : 'As of'} {data.asOf} · {data.from} through {new Date(Date.parse(data.to) - 86400000).toISOString().slice(0, 10)} UTC · {data.creator || 'All creators'} · {data.categoryMissing ? 'Unknown category' : data.category || (data.categoryId ? `Game ${data.categoryId}` : 'All categories')} · {datesLabel} {indexedRetentionStart}–{latestDay}, checked {checkedAt} UTC · {data.freshness === 'stale' ? archive ? 'Archive catching up' : 'Catching up' : archive ? 'Archive ready' : 'Up to date'}</p> : indexedRetentionStart ? <p className="moments-muted">{`${datesLabel} ${indexedRetentionStart}–${latestDay} UTC · Checked ${checkedAt} UTC · Some channels only`} · Up to 30 days</p>
      : loading ? <p className="moments-muted">Checking which days are ready · Up to 30 days</p> : null}
    {data ? <p className="moments-muted">{data.coverage.state === 'partial' ? 'Some channels only' : 'Nothing counted yet'} · {data.coverage.indexedStreams.toLocaleString()} finished streams · {data.coverage.measuredMinutes.toLocaleString()} stream-minutes counted{data.dataThrough ? ` · Data through ${data.dataThrough}` : ''}</p> : null}
    {data ? <MomentCategoryBrowser facets={data.facets} selected={selected} byId={archive}
      onSelect={category => onChange(archive ? { categoryId: category || null, category: null, categoryMissing: null }
        : { category: category && category !== '__unknown__' ? category : null, categoryMissing: category === '__unknown__' ? 'true' : null })} /> : null}
    {data ? <p className="moments-muted" aria-label="Selection eligibility">
      {data.eligibility.totalDetections.toLocaleString()} matching moments · {data.items.length.toLocaleString()} of {data.eligibility.rankedDetections.toLocaleString()} shown
      {data.eligibility.excludedDetections > 0 ? <> · <span title="These moments have no full chat count to rank by.">{data.eligibility.excludedDetections.toLocaleString()} left out</span></> : null}
    </p> : null}
    {loading && !data ? <p role="status">Checking which days are ready, then loading moments…</p> : null}
    {error ? <section className="moments-notice" role="status"><h2>{invalid ? 'Check Explore filters' : 'Moments can’t load right now'}</h2><p>{error}</p>
      {!invalid ? <div className="moments-actions"><Link to="/analytics/moments?view=latest">Browse Latest moments</Link><Link to="/analytics">Open live activity</Link></div> : null}
    </section> : null}
  </section>
}
