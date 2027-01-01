import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { ALLOWED_PERMISSIONS, CONTENT_SCRIPT_MATCHES, permissionAllowlistForTarget } from '../scripts/extension-permission-allowlists.mjs'
import { TWITCH_SIGNIN_ENABLED } from '../src/shared/twitchSignIn.ts'
import { isSupportedTwitchUrl } from '../src/shared/twitchUrl.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

function loadManifest(name: string) {
  return JSON.parse(readFileSync(join(root, 'manifests', name), 'utf8')) as {
    permissions?: string[]
    host_permissions?: string[]
    optional_host_permissions?: string[]
    content_scripts?: Array<{ matches?: string[] }>
    web_accessible_resources?: Array<{ resources?: string[]; matches?: string[]; use_dynamic_url?: boolean }>
    version?: string
  }
}

// identity: Your Twitch follows opens Twitch's own sign-in window (src/background/twitchFollows.ts).
const EXPECTED_PERMISSIONS = ['storage', 'scripting', 'identity']
const EXPECTED_DEVELOPMENT_HOST_PERMISSIONS = [
  'https://api.streampulse.stream/*',
  'https://cdn.7tv.app/*',
  'https://cdn.betterttv.net/*',
  'https://cdn.streampulse.stream/*',
  'https://static-cdn.jtvnw.net/*',
  'https://cdn.frankerfacez.com/*',
  'https://*.twitch.tv/*',
]
// Store builds load emote, avatar and box-art images as plain <img> and fetch
// no image bytes, so they request only the API and Twitch.
const EXPECTED_STORE_HOST_PERMISSIONS = [
  'https://api.streampulse.stream/*',
  'https://*.twitch.tv/*',
]
const EXPECTED_OPTIONAL_HOST_PERMISSIONS = [
  'http://localhost:8081/*',
  'http://127.0.0.1:8081/*',
]
const EXPECTED_CONTENT_SCRIPT_MATCHES = ['https://www.twitch.tv/*', 'https://twitch.tv/*']
const EXPECTED_WEB_ACCESSIBLE_RESOURCES = [{
  resources: ['content/shadow.css'],
  matches: EXPECTED_CONTENT_SCRIPT_MATCHES,
}]
// Chromium builds also frame My Moments and Supporter in the panel's Settings window:
// only on www.twitch.tv, and only at the per-session address a content script knows.
// Firefox keeps the StreamPulse page button (not checked there yet).
const EXPECTED_CHROMIUM_WEB_ACCESSIBLE_RESOURCES = [...EXPECTED_WEB_ACCESSIBLE_RESOURCES, {
  resources: ['window-frame/index.html', 'window-frame/supporter.html'],
  matches: ['https://www.twitch.tv/*'],
  use_dynamic_url: true,
}]

describe('manifest targets', () => {
  it('development keeps localhost under optional_host_permissions only', () => {
    const manifest = loadManifest('development.json')
    expect(manifest.permissions).toEqual(EXPECTED_PERMISSIONS)
    expect(manifest.host_permissions).toEqual(EXPECTED_DEVELOPMENT_HOST_PERMISSIONS)
    expect(manifest.optional_host_permissions).toEqual(EXPECTED_OPTIONAL_HOST_PERMISSIONS)
    for (const host of manifest.host_permissions ?? []) {
      expect(host.includes('localhost') || host.includes('127.0.0.1')).toBe(false)
    }
  })

  it('CWS, Edge, and Firefox store manifests have no localhost or loopback permissions', () => {
    for (const name of ['cws.json', 'edge.json', 'firefox.json'] as const) {
      const manifest = loadManifest(name)
      expect(manifest.permissions).toEqual(EXPECTED_PERMISSIONS)
      expect(manifest.host_permissions).toEqual(EXPECTED_STORE_HOST_PERMISSIONS)
      expect(manifest.optional_host_permissions ?? []).toEqual([])
      const allHosts = [...(manifest.host_permissions ?? []), ...(manifest.optional_host_permissions ?? [])]
      for (const host of allHosts) {
        expect(host.includes('localhost') || host.includes('127.0.0.1')).toBe(false)
      }
    }
  })

  it('package gate allowlist matches each checked-in manifest', () => {
    for (const target of ['development', 'cws', 'edge', 'firefox'] as const) {
      const manifest = loadManifest(`${target}.json`)
      const allow = permissionAllowlistForTarget(target)
      expect(manifest.permissions, target).toEqual(allow.permissions)
      expect(manifest.host_permissions, target).toEqual(allow.host_permissions)
      expect(manifest.optional_host_permissions ?? [], target).toEqual(allow.optional_host_permissions)
    }
  })

  it('root manifest.json stays aligned with development for Load unpacked', () => {
    const rootManifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'))
    const development = loadManifest('development.json')
    expect(rootManifest).toEqual(development)
  })

  it('requests identity for Your Twitch follows, never identity.email, external messaging or a store key', () => {
    // Your Twitch follows uses identity.launchWebAuthFlow in every build; Sign in
    // with Twitch stays compiled off and needs nothing more when it turns on.
    expect(TWITCH_SIGNIN_ENABLED).toBe(false)
    expect(ALLOWED_PERMISSIONS).toContain('identity')
    for (const name of ['development.json', 'cws.json', 'edge.json', 'firefox.json'] as const) {
      const manifest = JSON.parse(readFileSync(join(root, 'manifests', name), 'utf8')) as Record<string, unknown> & { permissions?: string[] }
      expect(manifest.permissions).toContain('identity')
      // identity.email is the variant Chrome warns about; the flow never needs it.
      expect(manifest.permissions).not.toContain('identity.email')
      expect(manifest).not.toHaveProperty('externally_connectable')
      if (name !== 'development.json') expect(manifest).not.toHaveProperty('key')
    }
    const rootManifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8')) as { permissions?: string[] }
    expect(rootManifest.permissions).toContain('identity')
  })

  it('loads the page script only on the Twitch pages Pulse runs on, never on sign-in or other subdomains', () => {
    expect(CONTENT_SCRIPT_MATCHES).toEqual(EXPECTED_CONTENT_SCRIPT_MATCHES)
    for (const match of CONTENT_SCRIPT_MATCHES) expect(isSupportedTwitchUrl(match), match).toBe(true)
    for (const name of ['development.json', 'cws.json', 'edge.json', 'firefox.json'] as const) {
      const manifest = loadManifest(name)
      const matches = manifest.content_scripts?.flatMap((entry) => entry.matches ?? []) ?? []
      expect(matches).toEqual(EXPECTED_CONTENT_SCRIPT_MATCHES)
      expect(manifest.web_accessible_resources).toEqual(name === 'firefox.json' ? EXPECTED_WEB_ACCESSIBLE_RESOURCES : EXPECTED_CHROMIUM_WEB_ACCESSIBLE_RESOURCES)
    }
  })
})
