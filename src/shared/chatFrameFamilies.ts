import type { ChatEffectFrame } from './chatEffects.ts'

/** The frames as Settings and the FX picker show them, by family: the word typed, and what it does. */
export const FRAME_FAMILIES: ReadonlyArray<[string, ReadonlyArray<[ChatEffectFrame, string]>]> = [
  ['Lights', [['sign', 'A neon sign with a colour on each side. The tubes flicker on.'], ['trail', 'A light runs once round the edge.'], ['storm', 'A crackle of lightning that settles.'], ['circuit', 'A signal runs along a circuit board.'], ['outrun', 'A sunset over a neon grid.']]],
  ['Retro', [['arcade', 'Marquee bulbs that chase, then stay lit.'], ['pixel', 'A dialogue box from an old role-playing game.'], ['crt', 'An old screen that opens from a line.'], ['vhs', 'A tape that tracks for a second, then holds.'], ['tape', 'The reels turn, then stop.']]],
  ['Elements', [['fire', 'Flames along the top that burn down low.'], ['frost', 'Ice feathers in, and icicles stay.'], ['aqua', 'A tank that fills, with a few bubbles.'], ['bloom', 'A vine grows round and flowers open.']]],
  ['Treasure', [['gilded', 'A gold frame with two gems and one glint.'], ['rune', 'Carved stone with three marks that light up.'], ['holo', 'A foil trading card that catches the light.']]],
  ['Paper and print', [['ink', 'A comic panel with a bold burst.'], ['ticket', 'A stub that tears along the dots.'], ['signal', 'A pulse travels along the top edge.']]],
]
