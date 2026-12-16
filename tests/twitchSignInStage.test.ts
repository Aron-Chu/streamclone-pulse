import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { loadManifestForTarget, manifestForTwitchSignInStage, resolveTwitchSignInStage } from '../scripts/extension-target.mjs'
import { TWITCH_SIGNIN_ENABLED, TWITCH_SIGNIN_STAGE, parseTwitchSignInStage } from '../src/shared/twitchSignIn.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const manifest = (name: string) => JSON.parse(readFileSync(join(root, 'manifests', `${name}.json`), 'utf8')) as { permissions: string[] }

describe('Sign in with Twitch build stage (PULSE_EXTENSION_TWITCH_SIGNIN)', () => {
  it('is off by default, in tests and in every unset build', () => {
    expect(TWITCH_SIGNIN_STAGE).toBe('off')
    expect(TWITCH_SIGNIN_ENABLED).toBe(false)
    for (const target of ['development', 'cws', 'edge', 'firefox']) {
      expect(resolveTwitchSignInStage(target, undefined)).toBe('off')
      expect(resolveTwitchSignInStage(target, '')).toBe('off')
      expect(resolveTwitchSignInStage(target, 'off')).toBe('off')
    }
    expect(parseTwitchSignInStage('anything')).toBe('off')
  })

  it('accepts tester and public for development builds', () => {
    expect(resolveTwitchSignInStage('development', 'tester')).toBe('tester')
    expect(resolveTwitchSignInStage('development', ' PUBLIC ')).toBe('public')
  })

  it('rejects unknown values instead of guessing', () => {
    expect(() => resolveTwitchSignInStage('development', 'on')).toThrow(/unknown PULSE_EXTENSION_TWITCH_SIGNIN/)
    expect(() => resolveTwitchSignInStage('development', '1')).toThrow(/expected one of off, tester, public/)
  })

  it('refuses tester in every store build', () => {
    for (const target of ['cws', 'edge', 'firefox']) {
      expect(() => resolveTwitchSignInStage(target, 'tester')).toThrow(/development and preview builds only/)
    }
  })

  it.each(['cws', 'edge', 'firefox'])('only requests identity for an enabled Twitch feature in %s', target => {
    try {
      vi.stubEnv('PULSE_EXTENSION_TWITCH_SIGNIN', 'off')
      for (const client of ['', '  ', 'invalid-value']) {
        vi.stubEnv('PULSE_TWITCH_FOLLOWS_CLIENT_ID', client)
        expect(loadManifestForTarget(target).permissions).toEqual(['storage', 'scripting'])
      }
      vi.stubEnv('PULSE_TWITCH_FOLLOWS_CLIENT_ID', 'fixture')
      expect(loadManifestForTarget(target).permissions).toEqual(['storage', 'scripting', 'identity'])
      vi.stubEnv('PULSE_TWITCH_FOLLOWS_CLIENT_ID', '')
      vi.stubEnv('PULSE_EXTENSION_TWITCH_SIGNIN', 'public')
      expect(loadManifestForTarget(target).permissions).toEqual(['storage', 'scripting', 'identity'])
    } finally { vi.unstubAllEnvs() }
  })

  it('refuses public in a store build until that store manifest requests identity (spec E3)', () => {
    // The checked-in store manifests now request identity for Your Twitch
    // follows, so the guard is checked against a manifest without it.
    const before = { permissions: ['storage', 'scripting'] }
    for (const target of ['cws', 'edge', 'firefox']) {
      expect(manifest(target).permissions).toContain('identity')
      expect(() => resolveTwitchSignInStage(target, 'public', before)).toThrow(/needs the .* manifest to request identity first/)
      expect(resolveTwitchSignInStage(target, 'public', { permissions: ['storage', 'scripting', 'identity'] })).toBe('public')
    }
  })

  it('gives the content script the same stage as the worker and options', async () => {
    // The panel's bookmark copy reads TWITCH_SIGNIN_ENABLED; without the define
    // the content script always read 'off', whatever the build's stage.
    const { default: content } = await import('../vite.content.config.ts')
    const { default: pages } = await import('../vite.config.ts')
    expect(content.define?.__TWITCH_SIGNIN_STAGE__).toBe(JSON.stringify('off'))
    expect(content.define?.__TWITCH_SIGNIN_STAGE__).toBe(pages.define?.__TWITCH_SIGNIN_STAGE__)
  })

  it('adds identity to the generated development manifest only when Twitch is on, never identity.email', () => {
    // A development manifest without identity (the checked-in one now has it for Your Twitch follows).
    const development = { ...manifest('development'), permissions: ['storage', 'scripting'] }
    expect(manifestForTwitchSignInStage(development, 'development', 'off')).toBe(development)
    for (const stage of ['tester', 'public']) {
      const generated = manifestForTwitchSignInStage(development, 'development', stage)
      expect(generated.permissions).toEqual([...development.permissions, 'identity'])
      expect(generated.permissions).not.toContain('identity.email')
      // The manifest passed in is untouched.
      expect(development.permissions).not.toContain('identity')
    }
    // Already requested: the checked-in development manifest is returned as is.
    const checkedIn = manifest('development')
    expect(checkedIn.permissions).toContain('identity')
    expect(manifestForTwitchSignInStage(checkedIn, 'development', 'tester')).toBe(checkedIn)
    // Public sign-in retains identity in store builds.
    const cws = manifest('cws')
    expect(manifestForTwitchSignInStage(cws, 'cws', 'public')).toBe(cws)
  })
})
