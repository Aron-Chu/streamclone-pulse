import { createContext } from 'react'

/**
 * Counts how often the panel has left for the Chat tab. The panel stays mounted
 * there, so state that should start fresh on each visit, like Spikes, resets
 * when this changes, as it did when the panel remounted.
 */
export const PanelLeavesContext = createContext(0)
