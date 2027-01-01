/** A part that stays put while the page scrolls under it: a glass card of its own. */
export const FLOATING_GLASS = '-webkit-backdrop-filter: blur(24px) saturate(1.6); backdrop-filter: blur(24px) saturate(1.6); background: rgb(36 36 39 / 0.72); border: 0; border-radius: 20px; box-shadow: inset 0 1px 0.5px -0.5px rgb(255 255 255 / 0.22), 0 8px 24px rgb(0 0 0 / 0.3);'

/** The same card for people who asked for less transparency. */
export const FLOATING_SOLID = '-webkit-backdrop-filter: none; backdrop-filter: none; background: #242427;'
