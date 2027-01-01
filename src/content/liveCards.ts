import { LiveCards, PlayerCatchUp } from '../ui/liveCards/LiveCards.tsx'
import { MiniDock } from '../ui/MiniDock.tsx'

/**
 * Entry of `content/live-cards.js` (src/shared/liveCardsContract.ts). The
 * worker injects it the first time a live panel or the Mini dock shows. It
 * draws nothing by itself; the overlay renders the views in its own tree.
 */
// Checked by shape: a page element with this id can show through window's named access.
if (typeof globalThis.__pulseLiveCards?.LiveCards !== 'function') globalThis.__pulseLiveCards = { LiveCards, PlayerCatchUp, MiniDock }
