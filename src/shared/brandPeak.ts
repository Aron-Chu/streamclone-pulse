/** Chorus as one line over its three bars, a little wider so the bars stay apart when it is 7 px tall (Neon trail). */
export const CHORUS_LINE = 'M0 49 L0 29 L17 22 L17 49 L23.5 49 L23.5 12 L40.5 5 L40.5 49 L47 49 L47 24 L64 17 L64 49'

/** The logo's dark tile, shared by the logo and the crest. */
export const BRAND_TILE = `<rect width='64' height='64' rx='14' fill='#050608'/>`

/** An SVG string as a CSS `url()` value, so a stylesheet can draw it with no script. */
export const svgCssUrl = (body: string): string =>
  `url("data:image/svg+xml,${`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'>${body}</svg>`.replace(/#/g, '%23').replace(/</g, '%3C').replace(/>/g, '%3E')}")`

/** Chorus, shared by the panel and Settings. Matches docs/readme/chorus.svg. */
export const CHORUS_SIDES = 'M6 29l14-6v19h-7l-7 8zM44 22l14-6v23h-7l-7 8z'
export const CHORUS_CENTER = 'M25 13l14-6v40h-7l-7 9z'
export const chorusGlyph = (sides: string): string =>
  `<path fill='${sides}' d='${CHORUS_SIDES}'/><path fill='#d0ff54' d='${CHORUS_CENTER}'/>`

export const brandLogoCssUrl = (): string => svgCssUrl(BRAND_TILE + chorusGlyph('#2dd4bf'))
