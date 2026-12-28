/**
 * Height the Top Moments card opens to, so swapping one moment for another
 * never moves the list below it: two rows of up to six emotes and one-line
 * reason and activity lines, the reserved action row, and the card's 8 px
 * bottom margin. Its slot holds any taller height it shows until it closes.
 */
/** Jump, Save and Clip on one 34 px row (27 Dec), a 4 px gap and a 14 px note. */
export const MOMENT_CARD_ACTIONS_HEIGHT = 52
export const MOMENT_CARD_HEIGHT = 173 + MOMENT_CARD_ACTIONS_HEIGHT - 28

/** The card's game line (16 px box art and its 4 px margin), reserved when the stream names its games. */
export const MOMENT_CARD_GAME_LINE_HEIGHT = 20
