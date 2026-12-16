import { afterEach, expect, it, vi } from 'vitest'
import { supporterAppearanceReply } from '../src/background/supporterAppearance.ts'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

it('distinguishes Chrome builds with and without Twitch sign-in from the same source', async () => {
  vi.stubEnv('EXTENSION_TARGET', 'cws')
  vi.stubEnv('STREAMPULSE_BUILD_ID', '')
  vi.stubEnv('PULSE_EXTENSION_TWITCH_SIGNIN', 'off')
  const off = (await import('../vite.config.ts')).default.define
  vi.resetModules()
  vi.stubEnv('PULSE_EXTENSION_TWITCH_SIGNIN', 'public')
  const on = (await import('../vite.config.ts')).default.define
  expect(off?.__TWITCH_SIGNIN_STAGE__).toBe('"off"')
  expect(on?.__TWITCH_SIGNIN_STAGE__).toBe('"public"')
  expect(on?.__EXTENSION_BUILD_ID__).not.toBe(off?.__EXTENSION_BUILD_ID__)
  expect(on?.__SUPPORTER_EARLY_ACCESS__).toBe('false')
})

it.each([
  ['development', undefined, false],
  ['development', 'on', true],
  ['development', 'typo', false],
  ['cws', 'on', false],
  ['edge', 'on', false],
  ['firefox', 'on', false],
] as const)('checks early access for %s with flag %s', async (target, flag, expected) => {
  vi.stubEnv('EXTENSION_TARGET', target)
  vi.stubEnv('PULSE_EXTENSION_SUPPORTER_EARLY_ACCESS', flag)
  const { default: build } = await import('../vite.config.ts')
  expect(build.define?.__SUPPORTER_EARLY_ACCESS__).toBe(JSON.stringify(expected))
})

it('does not reuse a saved free look for a signed-out viewer after upgrade', async () => {
  const readFinish = vi.fn().mockResolvedValue('halo')
  const readPaint = vi.fn()
  expect(await supporterAppearanceReply({ state: 'not_linked' }, readPaint, readFinish))
    .toStrictEqual({ type: 'SUPPORTER_APPEARANCE', finish: null, validForMs: 0 })
  expect(readFinish).not.toHaveBeenCalled()
  expect(readPaint).not.toHaveBeenCalled()
})
