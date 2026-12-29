# StreamPulse brand mark — Chorus

The StreamPulse mark is Chorus: three slanted bars on a near-black rounded tile,
a lime centre bar (`#d0ff54`) between two teal ones (`#2dd4bf`). It replaces
Peak, the single chart-peak line this file named from July to December 2026.

The owner chose it on 13 December 2026: "yes chorus is fine". That settles the
mark. It does not approve a deploy or a store listing change; each of those
still needs its own yes.

Where the website draws it:

- Component: `streampulse-web/src/ui/components/BrandMark.tsx` (`CHORUS_SIDES`, `CHORUS_CENTER`), used by the site header and footer
- Tab icon: `streampulse-web/public/favicon.svg`; `favicon.ico` and `apple-touch-icon.png` are rendered from it by `scripts/og/render-icons.mjs`
- Link-preview card: `streampulse-web/scripts/og/og-default.html`, rendered to `public/og-default.png` by `scripts/og/render-og-default.mjs`
- Structured data: the Organization's `logo` is the touch icon (`scripts/prerender.mjs`)

`tests/branding.test.tsx` checks that the component, the favicon and the card
source carry the same geometry, and that the rendered icons and card are not
the old Peak files.

The icon and card URLs carry `?v=chorus` so browsers and link-preview caches
fetch them again. Change the value the next time the mark changes.

## What stays Peak for now

- `streampulse-web/public/brand-peak.svg`: the extension's `scripts/gen-icons.mjs`
  draws the toolbar icons from it. The extension release switches the toolbar
  icons, the store icon (`store/cws/`) and the README header together, in the
  same window as the website. The store artwork remains a separate Chrome Web
  Store gate and must not be inferred from the website assets.
