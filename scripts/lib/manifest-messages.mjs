/**
 * The extension's store-facing name and summary live in public/_locales, one
 * messages.json per language, and every manifest names them as
 * __MSG_extName__ / __MSG_extDescription__ with default_locale "en". Chrome,
 * Edge and Firefox pick the browser's language and fall back to English; the
 * Chrome Web Store and the add-on sites show the localized name and summary.
 *
 * Scripts and tests that need the words (the package check, the promo tiles,
 * the store listing contract) read them through here, so English stays one
 * copy in public/_locales/en/messages.json.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/** The languages the package ships, in Chrome's _locales folder names. */
export const EXTENSION_LOCALES = ['en', 'es', 'pt_BR', 'ja', 'zh_TW']

/** The same locale files ship to all stores. Keep names within the shared 45-character limit. */
export const MANIFEST_TEXT_LIMITS = { extName: 45, extDescription: 132 }

const MESSAGE_REF = /^__MSG_(\w+)__$/

/** The messages.json of one locale under a _locales folder, as { key: message }. */
export function readLocaleMessages(localesDir, locale) {
  const path = join(localesDir, locale, 'messages.json')
  const raw = JSON.parse(readFileSync(path, 'utf8'))
  return Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, value?.message]))
}

/** The locale folders present under a _locales folder. */
export function listLocaleFolders(localesDir) {
  if (!existsSync(localesDir)) return []
  return readdirSync(localesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
}

/**
 * A manifest field as a person reads it: a __MSG_key__ reference resolved
 * through the given messages (keys are case-insensitive, as in Chrome), or the
 * value itself when it is plain text.
 */
export function resolveManifestText(value, messages) {
  const match = typeof value === 'string' ? MESSAGE_REF.exec(value) : null
  if (!match) return value
  const key = Object.keys(messages).find((name) => name.toLowerCase() === match[1].toLowerCase())
  if (key == null || typeof messages[key] !== 'string') {
    throw new Error(`manifest message ${match[1]} is not defined`)
  }
  return messages[key]
}

/**
 * The English name and summary of a manifest, read through the _locales folder
 * beside it (public/_locales in the source tree, _locales in dist).
 */
export function manifestEnglishText(manifest, localesDir) {
  const messages = readLocaleMessages(localesDir, manifest.default_locale ?? 'en')
  return {
    name: resolveManifestText(manifest.name, messages),
    description: resolveManifestText(manifest.description, messages),
  }
}
