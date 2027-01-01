/**
 * Validate a built extension dist/ and target ZIP for packaging gates.
 * Store targets REQUIRE the ZIP and validate extracted archive bytes via yauzl.
 *
 * Usage:
 *   node scripts/validate-extension-package.mjs --target=development|cws|edge|firefox
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import {
  compareZipEntriesToExpected,
  listPackableDistFiles,
  listZipEntries,
  targetArtifactNames,
  validateChecksumAgainstZip,
  validateIconPngFiles,
} from './extension-package-lib.mjs'
import {
  assertExactStringList,
  CONTENT_SCRIPT_MATCHES,
  firefoxDataCollectionErrors,
  firefoxDesktopCompatibilityErrors,
  permissionAllowlistForTarget,
  readExportedBooleanFlag,
} from './extension-permission-allowlists.mjs'
import { isStoreTarget, loadManifestForTarget, resolveExtensionTarget, usesIdentity } from './extension-target.mjs'
import { REMOTE_CODE_SCAN_NOTE } from './remote-code-scan.mjs'
import { isBinaryAssetPath, scanArchiveEntryBytes } from './archive-byte-scan.mjs'
import {
  cleanupExtractDir,
  compareExtractedToDist,
  extractZipToTemp,
} from './zip-byte-validate.mjs'
import { findSiblingFileDependencies } from './check-public-source-readiness.mjs'
import {
  stageExtensionAttribution,
  validateExtensionAttributionBytes,
} from './stage-extension-attribution.mjs'
import { textContainsHostedApiOrigin } from './lib/hosted-api-origin.mjs'
import {
  EXTENSION_LOCALES,
  MANIFEST_TEXT_LIMITS,
  listLocaleFolders,
  manifestEnglishText,
  readLocaleMessages,
} from './lib/manifest-messages.mjs'
import { checkDeviceLinkBundles } from './lib/device-link-package.mjs'
import { findStoreDeveloperMarkers } from './store-artifact-policy.mjs'
import { evaluateReleaseNotesGate, resolveCiPackageProbe } from './lib/release-notes-gate.mjs'
import { describeStoreDevHosts } from './lib/dev-host-scan.mjs'
import { findDynamicHtmlAssignments } from './lib/react-dom-inner-html.mjs'

const root = process.cwd()
const dist = join(root, 'dist')

const DEV_FORBIDDEN_CONTENT = [
  /localhost:\d+/i,
  /127\.0\.0\.1/i,
  /\[::1\]/i,
  /laptopworker/i,
  /file:\.\.\//i,
  /streampulse-backend/i,
]

function parseTargetArg(argv = process.argv.slice(2)) {
  const idx = argv.findIndex((a) => a === '--target' || a.startsWith('--target='))
  if (idx < 0) return resolveExtensionTarget(process.env.EXTENSION_TARGET)
  const raw = argv[idx].startsWith('--target=') ? argv[idx].slice('--target='.length) : argv[idx + 1]
  return resolveExtensionTarget(raw)
}

function fail(message) {
  console.error(`FAIL: ${message}`)
  process.exitCode = 1
}

function ok(message) {
  console.log(`OK: ${message}`)
}

function note(message) {
  console.log(`NOTE: ${message}`)
}

function listAllDistFiles(dir, base = dir) {
  const out = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...listAllDistFiles(full, base))
    else out.push(relative(base, full).split(sep).join('/'))
  }
  return out.sort((a, b) => a.localeCompare(b))
}

/**
 * The store name and summary are __MSG_ references into dist/_locales (see
 * scripts/lib/manifest-messages.mjs): English must read as the store listing,
 * and every shipped language must define both within the store limits.
 */
function validateManifestLocales(manifest) {
  const expectedName = 'StreamPulse: Twitch Chat Stats & Top Moments'
  const localesDir = join(dist, '_locales')
  if (manifest.default_locale !== 'en') {
    fail(`manifest default_locale must be "en", got ${JSON.stringify(manifest.default_locale)}`)
    return
  }
  let english
  try {
    english = manifestEnglishText(manifest, localesDir)
  } catch (error) {
    fail(`manifest name and description must resolve through _locales/en: ${error.message}`)
    return
  }
  if (english.name !== expectedName) {
    fail(`manifest name must be ${expectedName}, got ${JSON.stringify(english.name)}`)
  } else {
    ok(`REQUIRED: manifest name is ${expectedName}`)
  }
  const shipped = listLocaleFolders(localesDir)
  const missing = EXTENSION_LOCALES.filter((locale) => !shipped.includes(locale))
  const extra = shipped.filter((locale) => !EXTENSION_LOCALES.includes(locale))
  if (missing.length || extra.length) {
    fail(`_locales must hold exactly ${EXTENSION_LOCALES.join(', ')} (missing: ${missing.join(', ') || 'none'}; extra: ${extra.join(', ') || 'none'})`)
    return
  }
  for (const locale of shipped) {
    let messages
    try {
      messages = readLocaleMessages(localesDir, locale)
    } catch (error) {
      fail(`_locales/${locale}/messages.json does not parse: ${error.message}`)
      continue
    }
    for (const [key, limit] of Object.entries(MANIFEST_TEXT_LIMITS)) {
      const text = messages[key]
      if (typeof text !== 'string' || text.trim() === '') fail(`_locales/${locale} has no ${key}`)
      else if ([...text].length > limit) fail(`_locales/${locale} ${key} is ${[...text].length} characters, over ${limit}`)
    }
  }
  ok(`REQUIRED: store name and summary in ${shipped.join(', ')}, within the store limits`)
}

function validateManifest(manifest, target) {
  if (manifest.manifest_version !== 3) {
    fail(`manifest_version must be 3, got ${manifest.manifest_version}`)
  } else {
    ok('REQUIRED: manifest_version is 3')
  }

  validateManifestLocales(manifest)

  const expected = loadManifestForTarget(target)
  if (manifest.version !== expected.version) {
    fail(`manifest.version ${JSON.stringify(manifest.version)} != target ${target} version ${expected.version}`)
  } else {
    ok(`REQUIRED: version matches target ${target} (${manifest.version})`)
  }

  const allow = permissionAllowlistForTarget(target)
  if (!usesIdentity(target)) allow.permissions = allow.permissions.filter(p => p !== 'identity')
  for (const err of assertExactStringList(manifest.permissions ?? [], allow.permissions, 'permissions')) {
    fail(err)
  }
  for (const err of assertExactStringList(
    manifest.host_permissions ?? [],
    allow.host_permissions,
    'host_permissions',
  )) {
    fail(err)
  }
  for (const err of assertExactStringList(
    manifest.optional_host_permissions ?? [],
    allow.optional_host_permissions,
    'optional_host_permissions',
  )) {
    fail(err)
  }
  ok(`REQUIRED: exact permission allowlist for ${target}`)

  const backgroundEntry =
    target === 'firefox'
      ? manifest.background?.scripts?.[0]
      : manifest.background?.service_worker
  const backgroundLabel =
    target === 'firefox' ? 'background.scripts[0]' : 'background.service_worker'
  if (!backgroundEntry || typeof backgroundEntry !== 'string') {
    fail(`${backgroundLabel} missing`)
  } else if (!existsSync(join(dist, backgroundEntry))) {
    fail(`background bundle missing from dist: ${backgroundEntry}`)
  } else {
    ok(`REQUIRED: ${backgroundLabel} present: ${backgroundEntry}`)
  }
  if (target === 'firefox') {
    if (manifest.background?.service_worker) {
      fail('Firefox manifest must not rely on unsupported background.service_worker')
    }
    if (manifest.background?.type !== 'module') {
      fail('Firefox background module must declare background.type=module')
    }
    const compatibilityErrors = firefoxDesktopCompatibilityErrors(manifest.browser_specific_settings)
    for (const err of compatibilityErrors) fail(err)
    if (compatibilityErrors.length === 0) {
      try {
        const analyticsEnabled = readExportedBooleanFlag(
          readFileSync(join(root, 'src/shared/extensionAnalytics.ts'), 'utf8'),
          'EXTENSION_ANALYTICS_INGEST_ENABLED',
        )
        const diagnosticsEnabled = readExportedBooleanFlag(
          readFileSync(join(root, 'src/shared/diagnosticsBuild.ts'), 'utf8'),
          'EXTENSION_DIAGNOSTICS_INGEST_ENABLED',
        )
        const errors = firefoxDataCollectionErrors(
          manifest.browser_specific_settings?.gecko?.data_collection_permissions,
          expected.browser_specific_settings?.gecko?.data_collection_permissions,
          analyticsEnabled,
          diagnosticsEnabled,
        )
        for (const err of errors) fail(err)
        if (errors.length === 0) ok('REQUIRED: Firefox background module, Gecko ID, and data declarations configured')
      } catch (error) {
        fail(`Firefox upload switches could not be verified: ${error instanceof Error ? error.message : error}`)
      }
    }
  }

  const contentMatches = (manifest.content_scripts ?? []).flatMap(entry => entry.matches ?? [])
  if (JSON.stringify(contentMatches) !== JSON.stringify(CONTENT_SCRIPT_MATCHES)) {
    fail(`content_scripts matches must be ${CONTENT_SCRIPT_MATCHES.join(' and ')} only, got ${JSON.stringify(contentMatches)}`)
  } else {
    ok('REQUIRED: content_scripts match only the Twitch pages Pulse runs on')
  }

  const contentJs = manifest.content_scripts?.[0]?.js?.[0]
  if (!contentJs || !existsSync(join(dist, contentJs))) {
    fail(`content script missing from dist: ${contentJs ?? '(none)'}`)
  } else {
    ok(`REQUIRED: content script present: ${contentJs}`)
  }

  const popup = manifest.action?.default_popup
  if (!popup || !existsSync(join(dist, popup))) {
    fail(`default_popup missing from dist: ${popup ?? '(none)'}`)
  } else {
    ok(`REQUIRED: popup present: ${popup}`)
  }

  const sharedOptionsHost = ['options/index.html', 'options/options.js']
  const missingSharedOptionsFiles = sharedOptionsHost.filter((path) => !existsSync(join(dist, path)))
  if (missingSharedOptionsFiles.length) {
    fail(`packaged shared settings host missing: ${missingSharedOptionsFiles.join(', ')}`)
  } else {
    ok('REQUIRED: packaged shared settings host present')
  }

  const options = manifest.options_page
  if (isStoreTarget(target)) {
    if (options) fail(`store manifest must keep user settings inline, found options_page=${options}`)
    else ok('REQUIRED: store manifest has no separate options page')
  } else if (!options || !existsSync(join(dist, options))) {
    fail(`development options_page missing from dist: ${options ?? '(none)'}`)
  } else {
    ok(`REQUIRED: developer options present: ${options}`)
  }

  for (const [size, iconPath] of Object.entries(manifest.icons ?? {})) {
    if (!existsSync(join(dist, iconPath))) fail(`icon ${size} missing: ${iconPath}`)
  }
  const iconCheck = validateIconPngFiles(dist)
  if (!iconCheck.ok) {
    for (const error of iconCheck.errors) fail(`REQUIRED: icon PNG gate: ${error}`)
  } else {
    ok('REQUIRED: icons present with PNG signature + exact 16/48/128 dimensions')
  }

  const expectedIconMap = {
    '16': 'icons/icon16.png',
    '48': 'icons/icon48.png',
    '128': 'icons/icon128.png',
  }
  for (const [size, path] of Object.entries(expectedIconMap)) {
    if (manifest.icons?.[size] !== path) {
      fail(`manifest.icons[${size}] must be ${path}, got ${JSON.stringify(manifest.icons?.[size])}`)
    }
  }
}

function reportArchiveHits(rel, hits) {
  for (const hit of hits) {
    if (hit.ruleId === 'private-key-header') fail(`private key material in ${rel}`)
    else if (hit.ruleId === 'absolute-machine-path') fail(`absolute machine path leak in ${rel}`)
    else if (hit.ruleId === 'sibling-private-path') fail(`sibling/private path reference in ${rel}`)
    else if (hit.ruleId === 'sourcemap-file') fail(`source map present: ${rel}`)
    else if (hit.ruleId === 'env-file') fail(`env file packaged: ${rel}`)
    else if (hit.ruleId.startsWith('remote-code:')) {
      fail(`remote-code ${hit.ruleId.slice('remote-code:'.length)} in ${rel}`)
    } else {
      fail(`archive canary ${hit.ruleId} in ${rel}`)
    }
  }
}

/** Store bundles must not spell a development host or port, plainly or encoded. */
function scanStoreDevHosts(rel, text) {
  for (const finding of describeStoreDevHosts(text)) {
    fail(`store artifact spells a development host in ${rel}: ${finding}`)
  }
}

function scanTextArtifact(rel, contents, store) {
  const result = scanArchiveEntryBytes(rel, Buffer.from(String(contents ?? ''), 'utf8'), { store })
  reportArchiveHits(rel, result.hits)
  if (store) {
    for (const re of DEV_FORBIDDEN_CONTENT) {
      if (re.test(contents)) fail(`store artifact contains development string in ${rel}: ${re}`)
    }
    scanStoreDevHosts(rel, contents)
  }
}

function scanArchivedBuffer(rel, buf, store) {
  const result = scanArchiveEntryBytes(rel, buf, { store })
  reportArchiveHits(rel, result.hits)
  if (store) {
    const asText = buf.toString('utf8')
    for (const re of DEV_FORBIDDEN_CONTENT) {
      if (re.test(asText)) fail(`store artifact contains development string in ${rel}: ${re}`)
    }
    if (!isBinaryAssetPath(rel)) scanStoreDevHosts(rel, asText)
  }
}

function validateDistContents(store, target) {
  const packable = listPackableDistFiles(dist).filter((f) => f !== 'extension-target.json')
  const all = listAllDistFiles(dist)
  const mapsInDist = all.filter((f) => f.toLowerCase().endsWith('.map'))
  if (mapsInDist.length) {
    note(`dist contains ${mapsInDist.length} .map file(s); must be excluded from zip`)
  }

  let sawJs = false
  const expectedRuntimeTargetMarker = `streampulse-extension-runtime-target:${target}`
  const runtimeTargetMarkers = new Set()
  for (const rel of packable) {
    if (!/\.(js|mjs|html|css|json)$/i.test(rel)) continue
    const contents = readFileSync(join(dist, rel), 'utf8')
    scanTextArtifact(rel, contents, store)
    if (/\.js$/i.test(rel)) {
      sawJs = true
      if (store) {
        for (const marker of findStoreDeveloperMarkers(contents)) {
          fail(`store artifact contains developer tooling marker in ${rel}: ${marker}`)
        }
        // Firefox's add-on linter warns on these (UNSAFE_VAR_ASSIGNMENT); keep store bundles at zero.
        for (const offset of findDynamicHtmlAssignments(contents)) {
          fail(`store artifact assigns innerHTML/outerHTML from a non-string value in ${rel} at offset ${offset}`)
        }
      }
      for (const match of contents.matchAll(/streampulse-extension-runtime-target:[a-z]+/g)) {
        runtimeTargetMarkers.add(match[0])
      }
    }
  }
  if (!sawJs) fail('no JavaScript bundles found in packable dist set')
  else {
    ok(`scanned ${packable.length} packable text files`)
    note(REMOTE_CODE_SCAN_NOTE)
  }
  if (!runtimeTargetMarkers.has(expectedRuntimeTargetMarker)) {
    fail(`compiled runtime target marker missing: ${expectedRuntimeTargetMarker}`)
  }
  const conflictingRuntimeMarkers = [...runtimeTargetMarkers]
    .filter((marker) => marker !== expectedRuntimeTargetMarker)
  if (conflictingRuntimeMarkers.length) {
    fail(`compiled runtime target marker conflict: ${conflictingRuntimeMarkers.join(', ')}`)
  }
  if (runtimeTargetMarkers.size === 1 && runtimeTargetMarkers.has(expectedRuntimeTargetMarker)) {
    ok(`REQUIRED: compiled runtime target matches manifest (${target})`)
  }

  let foundHosted = false
  for (const rel of packable.filter((f) => f.endsWith('.js'))) {
    if (textContainsHostedApiOrigin(readFileSync(join(dist, rel), 'utf8'))) {
      foundHosted = true
      break
    }
  }
  if (!foundHosted) fail('hosted API default https://api.streampulse.stream not found in bundles')
  else ok('REQUIRED: hosted API default present in bundles')

  // Firefox builds compile the device link out (src/shared/deviceLink.ts); the
  // others keep it. The ZIP is checked byte-for-byte against these files.
  const bundles = Object.fromEntries(
    packable.filter((f) => f.endsWith('.js')).map((f) => [f, readFileSync(join(dist, f), 'utf8')]),
  )
  const deviceLink = checkDeviceLinkBundles(target, bundles)
  for (const error of deviceLink.errors) fail(error)
  if (!deviceLink.errors.length) ok(deviceLink.summary)

  return packable
}

async function validateZipBytes(target, packable, version, releaseGate) {
  const names = targetArtifactNames(target, version, { ciProbe: releaseGate.ciProbe })
  const zipPath = join(root, names.zipName)
  const checksumPath = join(root, names.checksumName)
  const store = isStoreTarget(target)

  if (!existsSync(zipPath)) {
    if (store) {
      fail(`REQUIRED: store zip missing: ${names.zipName}`)
      return
    }
    note(`${names.zipName} not present — zip gates skipped for development`)
    return
  }

  let entries
  let method
  try {
    ;({ entries, method } = await listZipEntries(zipPath))
  } catch (err) {
    fail(`REQUIRED: zip rejected: ${err instanceof Error ? err.message : err}`)
    return
  }

  const comparison = compareZipEntriesToExpected(entries, packable)
  if (!comparison.ok) {
    for (const error of comparison.errors) fail(`REQUIRED: ${error}`)
  } else {
    ok(`REQUIRED: zip entries match filtered dist set (${comparison.actual.length} via ${method})`)
  }

  const { extractDir, files, errors } = await extractZipToTemp(zipPath)
  try {
    if (errors.length) {
      for (const error of errors) fail(`REQUIRED: zip inspect: ${error}`)
      return
    }
    const byteCompare = compareExtractedToDist(files, dist)
    // extension-target.json is dist-only metadata — exclude from zip/dist byte compare
    const filteredErrors = byteCompare.errors.filter(
      (e) => !e.includes('extension-target.json'),
    )
    // Packable set may exclude extension-target; rebuild expected from packable
    const packableSet = new Set(packable)
    const fileKeys = Object.keys(files).filter((n) => !n.endsWith('/'))
    for (const rel of packable) {
      if (!files[rel]) fail(`extracted zip missing ${rel}`)
      else {
        const distBuf = readFileSync(join(dist, rel))
        if (!distBuf.equals(files[rel])) {
          fail(`extracted byte mismatch: ${rel}`)
        }
      }
    }
    for (const rel of fileKeys) {
      if (!packableSet.has(rel)) fail(`extracted unexpected entry: ${rel}`)
    }
    ok('REQUIRED: extracted ZIP bytes match selected-target dist packable set')

    if (!files['manifest.json']) {
      fail('REQUIRED: archived manifest.json missing')
      return
    }
    let archivedManifest
    try {
      archivedManifest = JSON.parse(files['manifest.json'].toString('utf8'))
    } catch (err) {
      fail(`REQUIRED: archived manifest.json unreadable: ${err instanceof Error ? err.message : err}`)
      return
    }
    const expectedManifest = loadManifestForTarget(target)
    if (JSON.stringify(archivedManifest) !== JSON.stringify(expectedManifest)) {
      fail('archived manifest.json does not exactly match target manifest source')
    } else {
      ok(`REQUIRED: archived manifest matches ${target}`)
    }

    for (const [rel, buf] of Object.entries(files)) {
      if (rel.endsWith('/')) continue
      scanArchivedBuffer(rel, buf, store)
    }
    ok('REQUIRED: scanned all extracted archive entry bytes')
  } finally {
    cleanupExtractDir(extractDir)
  }

  if (process.exitCode) {
    note(`skipping validation report ${names.reportName} after prior failures`)
    return
  }

  try {
    const checksum = validateChecksumAgainstZip(zipPath, checksumPath, names.zipName)
    ok(
      `REQUIRED: checksum matches zip (${checksum.digest}, ${checksum.bytes} bytes, name=${checksum.filename})`,
    )
  } catch (err) {
    fail(`REQUIRED: checksum validation failed: ${err instanceof Error ? err.message : err}`)
    return
  }

  if (process.exitCode) {
    note(`skipping validation report ${names.reportName} after checksum failure`)
    return
  }

  const report = {
    target,
    zipName: names.zipName,
    version,
    validatedAt: new Date().toISOString(),
    uploadable: releaseGate.uploadable,
    ...(releaseGate.ciProbe ? { ciPackageProbe: true } : {}),
    note: releaseGate.ciProbe ? 'CI package probe — NOT FOR UPLOAD' : 'not uploaded',
  }
  writeFileSync(join(root, names.reportName), JSON.stringify(report, null, 2))
  ok(`wrote validation report ${names.reportName}`)
}

/**
 * A store artifact must not ship a changelog that contradicts itself. When the
 * packaged version is still marked `unreleased`, the in-product changelog renders
 * both "Installed" and "Unreleased" on the same entry, which is fine locally but
 * is a factual error in a published listing. Fail closed rather than masking the
 * badge in the UI, so the manifest and the notes are reconciled before upload.
 * Only the CI package probe (scripts/lib/release-notes-gate.mjs) may continue
 * past an unreleased entry, and its artifacts are marked not uploadable.
 */
function validateReleaseNotes(manifest, target, ciProbe) {
  const notReady = { uploadable: false, ciProbe }
  const notesPath = join(root, 'src/shared/release-notes.json')
  if (!existsSync(notesPath)) {
    fail('src/shared/release-notes.json missing — the in-product changelog cannot be verified')
    return notReady
  }
  let notes
  try {
    notes = JSON.parse(readFileSync(notesPath, 'utf8'))
  } catch (err) {
    fail(`src/shared/release-notes.json is not valid JSON: ${err.message}`)
    return notReady
  }

  const gate = evaluateReleaseNotesGate({
    notes,
    version: manifest.version,
    storeTarget: isStoreTarget(target),
    probe: ciProbe,
  })
  for (const message of gate.oks) ok(`REQUIRED: ${message}`)
  for (const message of gate.notices) note(message)
  for (const message of gate.failures) fail(`${target}: ${message}`)
  return { uploadable: gate.uploadable, ciProbe }
}

async function main() {
  const target = parseTargetArg()
  const ciProbe = resolveCiPackageProbe()
  if (ciProbe.error) {
    fail(ciProbe.error)
    process.exit(1)
  }
  if (!existsSync(join(dist, 'manifest.json'))) {
    fail('dist/manifest.json missing — run npm run build / package:* first')
    process.exit(process.exitCode ?? 1)
  }

  const manifest = JSON.parse(readFileSync(join(dist, 'manifest.json'), 'utf8'))
  const targetMetaPath = join(dist, 'extension-target.json')
  if (existsSync(targetMetaPath)) {
    const meta = JSON.parse(readFileSync(targetMetaPath, 'utf8'))
    if (meta.target !== target) {
      fail(`dist/extension-target.json target=${JSON.stringify(meta.target)} != --target=${target}`)
    } else {
      ok(`REQUIRED: dist target metadata matches ${target}`)
    }
  } else if (isStoreTarget(target)) {
    fail('store packages require dist/extension-target.json from a target-aware build')
  }

  validateManifest(manifest, target)
  const releaseGate = validateReleaseNotes(manifest, target, ciProbe.enabled)

  // Attribution is mandatory — stage if a local dist was built without zip-dist,
  // then require exact byte match to repo LICENSE / NOTICE / packages/NOTICE.
  stageExtensionAttribution(dist)
  const attribution = validateExtensionAttributionBytes(dist)
  if (!attribution.ok) {
    for (const error of attribution.errors) fail(error)
  } else {
    ok('REQUIRED: LICENSE + NOTICE + third-party-notices.txt byte-match repo sources')
  }

  const packable = validateDistContents(isStoreTarget(target), target)
  for (const required of ['LICENSE', 'NOTICE', 'third-party-notices.txt']) {
    if (!packable.includes(required)) {
      fail(`REQUIRED: packable set missing attribution file ${required}`)
    }
  }
  await validateZipBytes(target, packable, manifest.version, releaseGate)

  const rpr6 = findSiblingFileDependencies()
  if (rpr6.length) {
    fail('RPR-6 blocker: sibling file: dependencies remain (clean public source required)')
    for (const hit of rpr6) fail(`  [${hit.source}] ${hit.section} ${hit.name}=${hit.spec}`)
  } else {
    ok('REQUIRED: public-source readiness (no escaping sibling file: deps)')
  }

  if (process.exitCode) {
    console.error('Package validation failed')
    process.exit(process.exitCode)
  }
  console.log(`Package validation passed (target=${target})`)
}

main().catch((err) => {
  console.error(err instanceof Error ? err.stack : err)
  process.exit(1)
})
