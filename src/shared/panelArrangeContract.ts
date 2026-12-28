/**
 * Contract between the Twitch content script and `content/panel-arrange.js`,
 * the lazily injected script that carries the live panel's edit mode (W1 hold
 * to move: drag, Move up / Move down, remove and Undo, the Add sheet,
 * src/ui/PanelArrange.tsx), so it never counts against the content script's
 * size budget. The hold that opens it and the bar's Arrange button stay in
 * the content script (src/ui/usePanelArrange.tsx).
 *
 * Edit mode renders inside the overlay's own React tree, so it takes React and
 * React DOM's portals from the content script, never a copy. It holds no state
 * of its own between visits: the layout comes in as a prop and goes back
 * through `onLayout`, which saves it. Everything else it uses is pure and is
 * bundled into the script itself.
 */

import type { IslandTiles } from './islandsContract.ts'
import type { PanelLayout, PanelIsland } from './storage.ts'

/** Packages the script takes whole from the host: package → host key. */
export const PANEL_ARRANGE_SHARED_PACKAGES = {
  react: 'react',
  'react/jsx-runtime': 'jsx',
  'react-dom': 'dom',
} as const

/** The script takes no stateful module from the host. */
export const PANEL_ARRANGE_SHARED_MODULES = {} as const

export interface PanelArrangeHost {
  react: typeof import('react')
  jsx: typeof import('react/jsx-runtime')
  dom: Pick<typeof import('react-dom'), 'createPortal'>
}

/**
 * A hold that turned into a drag before edit mode loaded: which island, and
 * where the pointer is. The content script keeps `x`, `y` and `up` current
 * until edit mode takes the drag over.
 */
export interface PanelArrangeGrab {
  id: PanelIsland
  x: number
  y: number
  up: boolean
}

export interface PanelArrangeProps {
  /** The panel (.pulse-shell): edit mode finds its islands and draws its sheet in it. */
  shell: HTMLElement
  layout: PanelLayout
  /** Rejected change to retry. The panel has already returned to the saved layout. */
  retry?: PanelLayout
  /** Reset's layout: every island in the default order, the Add sheet's extras off. */
  defaults: PanelLayout
  /**
   * Draws and saves a new layout (a save the same as the stored layout is skipped). `only` does one
   * half: a removal saves at the press while its island still shrinks, and draws when the shrink ends.
   */
  onLayout: (layout: PanelLayout, only?: 'draw' | 'save') => void
  /** The Add sheet's picture boxes for content/islands.js to fill while it is open; null when it closes. */
  onTiles?: (tiles: IslandTiles | null) => void
  /** Leaves edit mode; `refocus` puts focus back on the bar's Arrange button. */
  onDone: (refocus: boolean) => void
  /** Set when a hold opened edit mode; null when the Arrange button did. */
  grab: PanelArrangeGrab | null
}

export type PanelArrangeView = (props: PanelArrangeProps) => import('react').ReactNode

/**
 * ★1B: one Add to panel sheet. The top (content/top-slot.js) asks for it at Top strip by setting
 * `data-ar-open` on the panel and sending it `pulse-ar-open`; the attribute covers a sheet still
 * loading. While the sheet is open it sends the panel `pulse-ar-strip` with this shelf, and null
 * when it closes, and the top draws its widget gallery there. Type only: neither script imports the other.
 */
export interface TopShelf {
  el: HTMLElement
  /** React DOM's portal, which content/top-slot.js doesn't take from the host. */
  portal: PanelArrangeHost['dom']['createPortal']
}

declare global {
  /** Set by the content script before it asks for the script; read once when the script runs. */
  var __pulseArrangeHost: PanelArrangeHost | undefined
  /** Registered by content/panel-arrange.js in the extension's isolated world. */
  var __pulseArrange: PanelArrangeView | undefined
}
