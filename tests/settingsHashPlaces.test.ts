// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { initialSection } from '../src/options/SettingsHostShell.tsx'
import { libraryViewFromHash } from '../src/options/MyMomentsPage.tsx'

describe('places inside a settings section', () => {
  afterEach(() => { window.location.hash = '' })

  it('#moments-history opens My Moments; #moments-storage opens Privacy & data, where My Moments history now lives', () => {
    window.location.hash = '#moments-history'
    expect(initialSection()).toBe('moments')
    window.location.hash = '#moments-storage'
    expect(initialSection()).toBe('privacy')
    window.location.hash = '#pulse-background'
    expect(initialSection()).toBe('pulse')
  })

  it('an address that only names something every object has lands on Panel', () => {
    for (const hash of ['#constructor', '#toString', '#__proto__', '#hasOwnProperty']) {
      window.location.hash = hash
      expect(initialSection(), hash).toBe('pulse')
    }
  })

  it('each address opens its My Moments view', () => {
    expect(libraryViewFromHash('#moments-history')).toBe('recent')
    expect(libraryViewFromHash('#moments')).toBe('saved')
    expect(libraryViewFromHash('#moments-storage')).toBe('saved')
    expect(libraryViewFromHash('')).toBe('saved')
  })
})
