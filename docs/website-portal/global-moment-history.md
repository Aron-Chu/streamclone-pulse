# Global Moment History

## Moments archive candidate (schema version 2)

The Day river checks `/v1/public/discovery/ranked/availability` for the archive's
UTC date range before requesting a month or day. Each request spans at most 31
days. A date outside the returned range has no established archive coverage.
If the range shrinks, discard pages from the previous range and check
availability again. Before the first sweep there may be no complete days.

Biggest ranks moments by chat activity in their peak minute. The API returns
the ordering score for comparisons and cursors. The multiplier shown on a card
is rounded.

Archive reads and the archive writer sit behind server settings that default
off. Release verification requires a v2 response and populated dates.
An HTTP 200 from the general health endpoint only establishes service health.

## Earlier certified History (schema version 1)

History shows only verified retained UTC dates from indexed, completed public
broadcasts. It opens on the most recent certified range, at most 30 days.
Selecting a day narrows the ranking; creator and category filters are optional.
Legacy `creator` parameters alone do not scope History; an explicit creator
filter adds `scope=creator`. Older year and month links explain the available
range instead of implying a durable year archive.

## Ranking and calendar contract

- Explore and History request `sort=volume` from
  `/v1/public/discovery/ranked`. It ranks detected moments from indexed,
  completed broadcasts by chat activity; it does not list every busy minute or
  stream.
- Relative `sort=top` stays hidden for now.
- `/v1/public/discovery/ranked/availability` establishes the server's UTC date,
  exclusive certified end, verified lower bound, certificate generation, and
  daily measurement cells. History's compact heatmap uses these cells, not the
  legacy unranked month or year activity endpoint. The ranking response must
  carry matching bounds and generation before the calendar is shown.
- The date window is inclusive in the UI and exclusive at the API end. The
  open UTC day belongs in Latest. A custom Explore range can cover at most 30
  certified days. Pagination stays bound to its certificate generation and
  first-page snapshot.
- A measured day may cover only part of the indexed broadcasts. A day with no
  indexed measurement is distinct from a measured day with zero detections.
  An expired, revoked, or unavailable certificate hides the calendar and
  ranking rather than showing a quiet day.

## Verification and release status

History covers only recent broadcasts that the backend has indexed and
verified. If the underlying data changes, the backend withdraws the affected
dates until they are verified again. History is a recent indexed view, not a
promise of year-long retention.

Local browser fixtures verify date clipping, calendar/ranking agreement,
creator scope, pagination, error states, and narrow/desktop layouts. They are
not hosted-data evidence. The hosted ranked endpoint still returned 404 at the
September 23 audit; no production activation or populated History is implied
by the local candidate. Keep the separate Pulse Explorer route until a working
replacement has been demonstrated.

**2026-10-06 (owner request), updated 2026-10-27:** the History and Explore tabs
are hidden while the ranked backend is not deployed (`/ranked` and
`/ranked/availability` returned 404 on 2026-10-06). The Moments page hides them
itself and makes no `/ranked/availability` read for its tab row; showing them
again needs a site change and a deploy, not only a ready backend. Bookmarked
History and Explore links still show the not-deployed panel.
