import { createContext, useContext } from 'react'

/**
 * True inside a sample picture of the panel (the settings page's sample panel).
 * Parts that would ask the worker, fetch or poll (moment pictures, the
 * Afterglow loader) check it and stay local, so a sample sends nothing.
 */
export const SampleViewContext = createContext(false)

export const useSampleView = (): boolean => useContext(SampleViewContext)
