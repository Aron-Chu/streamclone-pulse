/**
 * Where the Settings window sits over Twitch (bigger Settings, ★ Wide, 30 Dec):
 * beside the panel, on the side with more room, it fills that room up to 1080,
 * as tall as the panel less a 12 px gap above and below. Without room for 600
 * px beside the panel, or without a panel to measure, it sits centred at 820 ×
 * 646 instead, inside a 16 px margin.
 */
export interface Box { left: number; top: number; width: number; height: number }
export interface Placement { box: Box; side: 'left' | 'right' | null }

const GAP = 12
const EDGE = 16
const WIDE = 1080
const CENTRED_WIDTH = 820
const MIN_WIDTH = 600
const MIN_HEIGHT = 420
const MAX_HEIGHT = 900
const CENTRED_HEIGHT = 646

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))

export function placeWindow(panel: Box | null, view: { width: number; height: number }): Placement {
  const maxHeight = Math.max(0, Math.min(MAX_HEIGHT, view.height - 2 * EDGE))
  const roomLeft = panel ? panel.left - GAP - EDGE : 0
  const roomRight = panel ? view.width - panel.left - panel.width - GAP - EDGE : 0
  const room = Math.max(roomLeft, roomRight)
  if (!panel || panel.width <= 0 || panel.height <= 0 || room < MIN_WIDTH) {
    const width = Math.max(0, Math.min(CENTRED_WIDTH, view.width - 2 * EDGE))
    const height = Math.min(CENTRED_HEIGHT, maxHeight)
    return { side: null, box: { left: Math.round((view.width - width) / 2), top: Math.round((view.height - height) / 2), width, height } }
  }
  const side = roomLeft >= roomRight ? 'left' : 'right'
  const width = Math.min(WIDE, room)
  const height = clamp(panel.height - 2 * GAP, Math.min(MIN_HEIGHT, maxHeight), maxHeight)
  // Centred on the panel, kept on screen.
  const top = clamp(Math.round(panel.top + (panel.height - height) / 2), EDGE, view.height - EDGE - height)
  const left = side === 'left' ? panel.left - GAP - width : panel.left + panel.width + GAP
  return { side, box: { left: Math.round(left), top, width: Math.round(width), height: Math.round(height) } }
}
