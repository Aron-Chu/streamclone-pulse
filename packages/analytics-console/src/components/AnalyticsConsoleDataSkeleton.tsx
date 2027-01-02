/**
 * Reserve a representative initial chart with one short named emote: 818 px at 390-609 px (toolbar wraps),
 * 786 px at 610-639 px, 778 px at 640-719 px, 878 px from 720 px (taller plot), and 874 px in the desktop
 * columns from 1280 px. Below 390 px Add emote takes its own row (+44 px and an 8 px gap; PlotOnChartStrip
 * sets it by the same 390 px step, so fonts do not decide it);
 * below 364 px the readout needs another 20 px line. Long names, additional emotes,
 * games and other content can wrap to more rows; this is not an all-data zero-layout-shift guarantee.
 *
 * Z01 (round 2): with `minuteTableOutside` (one column, under 1280 px) the "Minute-by-minute table" line
 * (12 px gap + 44 px summary) sits after the chart region, so each reserve under 1280 px is 56 px shorter:
 * 834, 814, 762, 730, 722 and 822 px. Desktop keeps 874 px.
 *
 * Session layout v2 moves the series buttons onto the number cards. Under 610 px they had a row of their own, so that
 * layout reserves 32 px less there, and its thin trimmer has a 44 px track, 14 px over the 30 px one: 816, 796, 744,
 * 744, 736 and 836 px, and 888 px on desktop, where the site's sp-session-top.css follows the chart box's wider padding.
 *
 * A readout-styled loading line paints before the data; its text stays out of the spoken status.
 */
export function AnalyticsConsoleDataSkeleton({ minuteTableOutside = false, seriesOnCards = false }: { minuteTableOutside?: boolean; seriesOnCards?: boolean } = {}) {
  const reserve = minuteTableOutside && seriesOnCards
    ? 'min-h-[51rem] min-[364px]:min-h-[49.75rem] min-[390px]:min-h-[46.5rem] min-[610px]:min-h-[46.5rem] sm:min-h-[46rem] min-[720px]:min-h-[52.25rem]'
    : minuteTableOutside
    ? 'min-h-[52.125rem] min-[364px]:min-h-[50.875rem] min-[390px]:min-h-[47.625rem] min-[610px]:min-h-[45.625rem] sm:min-h-[45.125rem] min-[720px]:min-h-[51.375rem]'
    : 'min-h-[55.625rem] min-[364px]:min-h-[54.375rem] min-[390px]:min-h-[51.125rem] min-[610px]:min-h-[49.125rem] sm:min-h-[48.625rem] min-[720px]:min-h-[54.875rem]'
  return (
    <div
      role="status"
      aria-label="Loading analytics chart"
      data-console-skeleton="chart"
      className={`flex ${reserve} ${seriesOnCards ? 'xl:min-h-[55.5rem]' : 'xl:min-h-[54.625rem]'} animate-pulse flex-col rounded border border-white/[0.07] bg-white/[0.025] p-4`}
    >
      <span className="sr-only">Loading analytics chart</span>
      <div className="ssc-head" aria-hidden="true">
        <div className="ssc ssc-top">
          <div className="ssc-ro-row">
            <p className="ssc-ro" data-console-skeleton-readout="">
              Latest · loading viewers, chat and emotes for every minute of this stream
            </p>
          </div>
        </div>
      </div>
      <div className="flex min-h-72 flex-1 flex-col justify-between gap-6" aria-hidden="true">
        <div className="space-y-3">
          <div className="h-4 w-40 rounded bg-zinc-800/80" />
          <div className="h-3 w-64 max-w-full rounded bg-zinc-800/60" />
        </div>
        <div className="flex min-h-52 flex-1 items-end gap-3 border-b border-l border-white/[0.07] px-3">
          <div className="h-20 flex-1 rounded-t bg-violet-500/10" />
          <div className="h-36 flex-1 rounded-t bg-cyan-500/10" />
          <div className="h-28 flex-1 rounded-t bg-violet-500/10" />
          <div className="h-44 flex-1 rounded-t bg-cyan-500/10" />
          <div className="h-24 flex-1 rounded-t bg-violet-500/10" />
        </div>
      </div>
    </div>
  )
}
