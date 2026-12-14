/** The original Peak path is used only for the optional Neon trail. */
export const BRAND_PEAK = 'M6 49 L14 49 L18.5 33 L23 46 L28.5 20 L32 5 L35.5 20 L41 46 L45.5 33 L50 49 L58 49'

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
