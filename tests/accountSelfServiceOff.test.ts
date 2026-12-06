import { describe, expect, it, vi } from 'vitest'
import { ACCOUNT_SELF_SERVICE_ENABLED } from '../src/shared/accountSelfService.ts'
import { TwitchSignIn, type TwitchSignInPorts } from '../src/background/twitchSignIn.ts'

// The switch-off build (the default): Download and Delete are compiled out of
// the worker, so even a port that says on sends nothing.
describe('Download and delete with the build switch off', () => {
  it('refuses every action without a request or a credential read', async () => {
    expect(ACCOUNT_SELF_SERVICE_ENABLED).toBe(false)
    const fetchMock = vi.fn()
    const withCredential = vi.fn()
    const account = { run: vi.fn(async () => ({ state: 'linked', accountId: 'a' })), withCredential, identityGeneration: 0 }
    const signIn = new TwitchSignIn({
      enabled: true,
      selfService: true,
      account: account as unknown as TwitchSignInPorts['account'],
      fetch: fetchMock as unknown as typeof fetch,
      surface: 'chrome',
      chromium: true,
      apiOrigin: 'https://api.example.test',
      hosted: async () => true,
      meta: { read: async () => null, write: async () => {} },
      profile: { read: async () => null, write: async () => {} },
    })
    expect((await signIn.exportAccount('interactive')).accountExport).toBe('disabled')
    expect((await signIn.deleteAccount()).accountDelete).toBe('disabled')
    expect((await signIn.checkDeleted()).accountDelete).toBe('disabled')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(withCredential).not.toHaveBeenCalled()
  })
})
