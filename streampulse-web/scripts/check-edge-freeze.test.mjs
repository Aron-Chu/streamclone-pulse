import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  APPROVAL_DOCUMENT, MIGRATION_APPROVAL_DOCUMENT, MIGRATION_EXCEPTION_FILE, EDGE_PATHS, EXCEPTION_FILE, WRANGLER_CONFIG_FILES, assertDeploySourceIsOriginMaster, assertEdgeFreeze,
  assertApexTargetForWorker, assertProductionPagesTarget, PRODUCTION_PAGES_ACCOUNT_SHA256, assertEdgeFreezeStructural, assertFreshPolicyHead, assertRemotePolicyFresh, checkRemotePolicyFresh, selectPolicyToken, pinnedRoutesBytes,
} from './check-edge-freeze.mjs'

const webRoot = join(dirname(fileURLToPath(import.meta.url)), '..')
const committed = {
  worker: readFileSync(join(webRoot, 'public/_worker.js')),
  routes: readFileSync(join(webRoot, 'public/_routes.json')),
  pin: JSON.parse(readFileSync(join(webRoot, EXCEPTION_FILE), 'utf8')),
}
// Fixed clock: expiry is enforced by the deploy gate, not by the date CI runs.
const now = new Date('2026-12-20T12:00:00Z')
// The broad /v1/* forwarder that master carried before this change (ED-1).
const BROAD_WORKER = `export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname.startsWith('/v1/')) {
      url.hostname = 'api.streampulse.stream'
      url.protocol = 'https:'
      url.port = '443'
      return fetch(new Request(url.toString(), request))
    }
    return env.ASSETS.fetch(request)
  },
}
`
const BROAD_ROUTES = '{"version":1,"include":["/v1/*"],"exclude":[]}\n'
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

test('production target requires an explicit canonical project and independent account agreement', () => {
  const account = 'a'.repeat(32)
  const env = { CLOUDFLARE_PAGES_PROJECT: 'streampulse-main', CLOUDFLARE_ACCOUNT_ID: account, PAGES_DEPLOY_EXPECTED_ACCOUNT_ID: account }
  const fixtureDigest = sha256(account)
  assert.match(PRODUCTION_PAGES_ACCOUNT_SHA256, /^[a-f0-9]{64}$/)
  assert.deepEqual(assertProductionPagesTarget(env, fixtureDigest), { project: 'streampulse-main', account })
  assert.deepEqual(assertProductionPagesTarget(Object.fromEntries(Object.entries(env).map(([k, v]) => [k, ` ${v} `])), fixtureDigest),
    { project: 'streampulse-main', account })
  for (const project of [undefined, '', ' ', 'streampulse-web', 'other-project']) {
    assert.throws(() => assertProductionPagesTarget({ ...env, CLOUDFLARE_PAGES_PROJECT: project }, fixtureDigest), /must explicitly select streampulse-main/)
  }
  for (const missing of [undefined, '', ' ', 'bad-account']) {
    assert.throws(() => assertProductionPagesTarget({ ...env, CLOUDFLARE_ACCOUNT_ID: missing }, fixtureDigest), /must explicitly identify/)
    assert.throws(() => assertProductionPagesTarget({ ...env, PAGES_DEPLOY_EXPECTED_ACCOUNT_ID: missing }, fixtureDigest), /must match the independently verified/)
  }
  assert.throws(() => assertProductionPagesTarget({ ...env, PAGES_DEPLOY_EXPECTED_ACCOUNT_ID: 'b'.repeat(32) }, fixtureDigest), /must match the independently verified/)
  assert.throws(() => assertProductionPagesTarget(env), /does not match the reviewed production account/)
  assert.deepEqual(env, { CLOUDFLARE_PAGES_PROJECT: 'streampulse-main', CLOUDFLARE_ACCOUNT_ID: account, PAGES_DEPLOY_EXPECTED_ACCOUNT_ID: account })
})

test('production CLI refuses missing, legacy or unapproved targets before dependencies or policy requests', () => {
  const account = 'a'.repeat(32)
  const validShape = { CLOUDFLARE_PAGES_PROJECT: 'streampulse-main', CLOUDFLARE_ACCOUNT_ID: account, PAGES_DEPLOY_EXPECTED_ACCOUNT_ID: account }
  const cases = [
    [{ ...validShape, CLOUDFLARE_PAGES_PROJECT: '' }, /must explicitly select/],
    [{ ...validShape, CLOUDFLARE_PAGES_PROJECT: 'streampulse-web' }, /must explicitly select/],
    [{ ...validShape, CLOUDFLARE_ACCOUNT_ID: '' }, /must explicitly identify/],
    [{ ...validShape, PAGES_DEPLOY_EXPECTED_ACCOUNT_ID: '' }, /must match the independently verified/],
    [{ ...validShape, PAGES_DEPLOY_EXPECTED_ACCOUNT_ID: 'b'.repeat(32) }, /must match the independently verified/],
    [validShape, /does not match the reviewed production account/],
  ]
  for (const [target, error] of cases) {
    const child = spawnSync(process.execPath, ['scripts/pages-deploy-prod.mjs'], {
      cwd: webRoot, encoding: 'utf8', timeout: 10_000,
      env: { ...process.env, ...target, CLOUDFLARE_API_TOKEN: '', GH_TOKEN: '', GITHUB_TOKEN: '' },
    })
    assert.equal(child.status, 1)
    assert.equal(child.stdout, '')
    assert.match(child.stderr, error)
    assert.ok(!child.stderr.includes(account))
    assert.doesNotMatch(child.stderr, /ERR_MODULE_NOT_FOUND|Running production deploy gates|Deploying dist/)
  }
})

function fixture(t, {
  worker = committed.worker, routes = committed.routes, pin = committed.pin,
  dist = true, distWorker = worker, distRoutes = routes, nested = false,
} = {}) {
  const top = mkdtempSync(join(tmpdir(), 'pulse-edge-freeze-'))
  t.after(() => rmSync(top, { recursive: true, force: true }))
  const root = nested ? join(top, 'streampulse-web') : top
  mkdirSync(join(root, 'public'), { recursive: true })
  if (worker !== null) writeFileSync(join(root, 'public/_worker.js'), worker)
  if (routes !== null) writeFileSync(join(root, 'public/_routes.json'), routes)
  if (dist) {
    mkdirSync(join(root, 'dist'))
    if (distWorker !== null) writeFileSync(join(root, 'dist/_worker.js'), distWorker)
    if (distRoutes !== null) writeFileSync(join(root, 'dist/_routes.json'), distRoutes)
  }
  if (pin !== null) writeFileSync(join(root, EXCEPTION_FILE), typeof pin === 'string' ? pin : JSON.stringify(pin, null, 2))
  return root
}

function rejects(root, detail, options = {}) {
  assert.throws(() => assertEdgeFreezeStructural(root, { now, ...options }), error => {
    assert.match(error.message, /^EDGE_FREEZE_APPROVAL_REQUIRED: /)
    assert.match(error.message, detail)
    return true
  })
}

test('the committed pin covers the committed Worker and routes with a 90-day expiry', () => {
  assert.deepEqual(Object.keys(committed.pin).sort(), ['approval', 'expires', 'routes', 'sha256'])
  assert.equal(committed.pin.sha256, sha256(committed.worker))
  assert.deepEqual(JSON.parse(committed.routes.toString('utf8')), committed.pin.routes)
  assert.equal(committed.routes.toString('utf8'), pinnedRoutesBytes(committed.pin.routes))
  assert.deepEqual(committed.pin.routes, { version: 1, include: ['/v1/account/*', '/v1/billing/*'], exclude: [] })
  assert.equal(committed.pin.expires, '2027-03-15')
  assert.equal(typeof committed.pin.approval, 'string')
  assert.match(committed.pin.approval, new RegExp(`^streampulse-sdlc@[0-9a-f]{40}:${escape(APPROVAL_DOCUMENT)}$`))
})

test('production rejects the unapproved prepared relay and arbitrary approval text', t => {
  for (const approval of ['PENDING OWNER: synthetic unapproved relay', 'Owner approved this relay', 'streampulse-sdlc@' + 'a'.repeat(40) + ':../other.md']) {
    assert.throws(() => assertEdgeFreeze(fixture(t, { pin: { ...committed.pin, approval } }), { now }), /approval must reference an immutable merged streampulse-sdlc document/)
  }
})

function mergedApprovalFixture(t, policyOverrides = {}) {
  const top = mkdtempSync(join(tmpdir(), 'pulse-edge-approval-'))
  t.after(() => rmSync(top, { recursive: true, force: true }))
  const product = join(top, 'streamclone-pulse')
  const web = join(product, 'streampulse-web')
  const sdlc = join(top, 'streampulse-sdlc')
  mkdirSync(join(web, 'public'), { recursive: true }); mkdirSync(join(web, 'dist'))
  mkdirSync(sdlc)
  const config = join(top, 'gitconfig'); writeFileSync(config, '')
  const env = { ...process.env, GIT_CONFIG_GLOBAL: config, GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid', GIT_COMMITTER_NAME: 'fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid' }
  const fixtureGit = (cwd, ...args) => {
    const result = spawnSync('git', args, { cwd, encoding: 'utf8', env })
    assert.equal(result.status, 0, `git ${args.join(' ')}: ${result.stderr}`)
    return result.stdout.trim()
  }
  fixtureGit(product, 'init', '--quiet', '--initial-branch=master')
  fixtureGit(sdlc, 'init', '--quiet', '--initial-branch=master')
  fixtureGit(sdlc, 'remote', 'add', 'origin', 'https://github.com/Aron-Chu/streampulse-sdlc.git')
  const policy = { version: 2, status: 'approved', workerSha256: committed.pin.sha256, routes: committed.pin.routes, expires: committed.pin.expires, ...policyOverrides }
  mkdirSync(dirname(join(sdlc, APPROVAL_DOCUMENT)), { recursive: true })
  const document = `# Synthetic test authority\n\n\`\`\`edge-approval-json\n${JSON.stringify(policy)}\n\`\`\`\n`
  writeFileSync(join(sdlc, APPROVAL_DOCUMENT), document)
  fixtureGit(sdlc, 'add', APPROVAL_DOCUMENT); fixtureGit(sdlc, 'commit', '--quiet', '-m', 'synthetic policy test')
  const revision = fixtureGit(sdlc, 'rev-parse', 'HEAD')
  fixtureGit(sdlc, 'update-ref', 'refs/remotes/origin/master', revision)
  const pin = { ...committed.pin, approval: `streampulse-sdlc@${revision}:${APPROVAL_DOCUMENT}` }
  writeFileSync(join(web, EXCEPTION_FILE), JSON.stringify(pin))
  for (const dir of ['public', 'dist']) {
    writeFileSync(join(web, dir, '_worker.js'), committed.worker)
    writeFileSync(join(web, dir, '_routes.json'), committed.routes)
  }
  return { web, sdlc, revision, fixtureGit, document, pin }
}

test('production admits only a merged immutable policy binding the exact prepared relay', t => {
  const { web, sdlc } = mergedApprovalFixture(t)
  assert.equal(assertEdgeFreeze(web, { now }).admitted.sha256, committed.pin.sha256)
  // An edited working-tree document is not an authority; only merged Git objects count.
  writeFileSync(join(sdlc, APPROVAL_DOCUMENT), 'working-tree text is deliberately ignored')
  assert.equal(assertEdgeFreeze(web, { now, sourceOnly: true }).admitted.sha256, committed.pin.sha256)
})

test('production rejects draft, mismatched, future/unmerged and superseded policy documents', t => {
  for (const policy of [{ status: 'draft' }, { version: 1 }, { workerSha256: 'b'.repeat(64) }, { expires: '2027-03-14' }, { routes: { ...committed.pin.routes, include: ['/v1/account/*'] } }, { bypass: true }]) {
    const { web } = mergedApprovalFixture(t, policy)
    assert.throws(() => assertEdgeFreeze(web, { now }), /approval document must be approved amendment version 2|does not bind the exact/)
  }
  const unmerged = mergedApprovalFixture(t)
  writeFileSync(join(unmerged.sdlc, APPROVAL_DOCUMENT), unmerged.document + '\nUnmerged change\n')
  unmerged.fixtureGit(unmerged.sdlc, 'commit', '--quiet', '-am', 'unmerged policy')
  const future = unmerged.fixtureGit(unmerged.sdlc, 'rev-parse', 'HEAD')
  writeFileSync(join(unmerged.web, EXCEPTION_FILE), JSON.stringify({ ...unmerged.pin, approval: `streampulse-sdlc@${future}:${APPROVAL_DOCUMENT}` }))
  assert.throws(() => assertEdgeFreeze(unmerged.web, { now }), /not merged into SDLC origin\/master/)
  const superseded = mergedApprovalFixture(t)
  writeFileSync(join(superseded.sdlc, APPROVAL_DOCUMENT), superseded.document + '\nRevoked\n')
  superseded.fixtureGit(superseded.sdlc, 'commit', '--quiet', '-am', 'supersede policy')
  superseded.fixtureGit(superseded.sdlc, 'update-ref', 'refs/remotes/origin/master', 'HEAD')
  assert.throws(() => assertEdgeFreeze(superseded.web, { now }), /superseded on SDLC origin\/master/)
})

test('production rejects an absent commit, wrong document path and noncanonical or credentialed origins', t => {
  for (const remote of ['https://github.com/other/streampulse-sdlc.git', 'https://credential@github.com/Aron-Chu/streampulse-sdlc.git', 'https://github.com/Aron-Chu/streampulse-sdlc.git?approved=1']) {
    const { web, sdlc, fixtureGit } = mergedApprovalFixture(t)
    fixtureGit(sdlc, 'remote', 'set-url', 'origin', remote)
    assert.throws(() => assertEdgeFreeze(web, { now }), /canonical streampulse-sdlc origin without embedded credentials/)
  }
  const { web, pin } = mergedApprovalFixture(t)
  writeFileSync(join(web, EXCEPTION_FILE), JSON.stringify({ ...pin, approval: `streampulse-sdlc@${'a'.repeat(40)}:${APPROVAL_DOCUMENT}` }))
  assert.throws(() => assertEdgeFreeze(web, { now }), /commit and SDLC origin\/master must exist locally/)
})

test('production rejects Git configuration URL rewriting of a foreign approval authority', t => {
  const { web, sdlc, fixtureGit } = mergedApprovalFixture(t)
  fixtureGit(sdlc, 'remote', 'set-url', 'origin', 'https://github.com/untrusted/fake.git')
  assert.throws(() => assertEdgeFreeze(web, { now }), /canonical streampulse-sdlc origin without embedded credentials/)
  const injected = {
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: 'url.https://github.com/Aron-Chu/streampulse-sdlc.git.insteadOf',
    GIT_CONFIG_VALUE_0: 'https://github.com/untrusted/fake.git',
  }
  // Never read or replace an inherited value; these variables belong only to
  // this synthetic test process and are deleted even when the assertion fails.
  for (const name of Object.keys(injected)) assert.equal(Object.hasOwn(process.env, name), false)
  Object.assign(process.env, injected)
  try {
    assert.throws(() => assertEdgeFreeze(web, { now }), /Git authority or configuration environment overrides are not permitted/)
  } finally {
    for (const name of Object.keys(injected)) delete process.env[name]
  }
})

test('production rejects repository/config/object authority environment overrides without reading their values', t => {
  const { web } = mergedApprovalFixture(t)
  for (const name of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_CONFIG_COUNT', 'GIT_CONFIG_KEY_0', 'GIT_CONFIG_VALUE_0', 'GIT_CONFIG_PARAMETERS', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_SYSTEM', 'GIT_NAMESPACE', 'GIT_REPLACE_REF_BASE', 'GIT_SHALLOW_FILE']) {
    assert.equal(Object.hasOwn(process.env, name), false)
    process.env[name] = 'synthetic-nonsecret-test-value'
    try {
      assert.throws(() => assertEdgeFreeze(web, { now }), /Git authority or configuration environment overrides are not permitted/)
    } finally { delete process.env[name] }
  }
})

test('production checks one raw local origin URL, ignoring insteadOf and conditional config includes', t => {
  const rewritten = mergedApprovalFixture(t)
  rewritten.fixtureGit(rewritten.sdlc, 'remote', 'set-url', 'origin', 'https://github.com/untrusted/fake.git')
  rewritten.fixtureGit(rewritten.sdlc, 'config', '--local', 'url.https://github.com/Aron-Chu/streampulse-sdlc.git.insteadOf', 'https://github.com/untrusted/fake.git')
  assert.throws(() => assertEdgeFreeze(rewritten.web, { now }), /canonical streampulse-sdlc origin without embedded credentials/)
  const duplicate = mergedApprovalFixture(t)
  duplicate.fixtureGit(duplicate.sdlc, 'config', '--local', '--add', 'remote.origin.url', 'https://github.com/Aron-Chu/streampulse-sdlc.git')
  assert.throws(() => assertEdgeFreeze(duplicate.web, { now }), /canonical streampulse-sdlc origin without embedded credentials/)
  const included = mergedApprovalFixture(t)
  included.fixtureGit(included.sdlc, 'config', '--local', '--unset-all', 'remote.origin.url')
  const includeFile = join(included.sdlc, '.git', 'synthetic-remote-config')
  writeFileSync(includeFile, '[remote "origin"]\nurl = https://github.com/Aron-Chu/streampulse-sdlc.git\n')
  included.fixtureGit(included.sdlc, 'config', '--local', `includeIf.gitdir:${included.sdlc.replaceAll('\\', '/')}/.git/.path`, includeFile.replaceAll('\\', '/'))
  assert.throws(() => assertEdgeFreeze(included.web, { now }), /canonical streampulse-sdlc origin without embedded credentials/)
})

test('admits the pinned Worker only when public/ and dist/ both carry it before expiry', t => {
  const result = assertEdgeFreezeStructural(fixture(t), { now })
  assert.deepEqual(result.admitted, {
    sha256: committed.pin.sha256, routes: committed.pin.routes, expires: '2027-03-15',
    approval: committed.pin.approval, checked: ['public', 'dist'],
  })
  assert.equal(assertEdgeFreezeStructural(fixture(t), { now: new Date('2027-03-14T23:59:59Z') }).admitted.sha256, committed.pin.sha256)
})

test('worker-free output passes with or without a pin', t => {
  assert.deepEqual(assertEdgeFreeze(fixture(t, { worker: null, routes: null }), { now }), { admitted: null })
  assert.deepEqual(assertEdgeFreeze(fixture(t, { worker: null, routes: null, pin: null }), { now }), { admitted: null })
})

test('rejects the old broad /v1/* Worker, with or without its broad routes', t => {
  rejects(fixture(t, { worker: BROAD_WORKER }), /public\/_worker\.js sha256 [0-9a-f]{64} does not match the pinned/)
  rejects(fixture(t, { worker: BROAD_WORKER, routes: BROAD_ROUTES }), /does not match the pinned/)
  rejects(fixture(t, { worker: BROAD_WORKER, routes: BROAD_ROUTES, pin: null }), /has no edge-freeze-exception\.json pin/)
  const repinned = { ...committed.pin, sha256: sha256(BROAD_WORKER), routes: JSON.parse(BROAD_ROUTES) }
  rejects(fixture(t, { worker: BROAD_WORKER, routes: BROAD_ROUTES, pin: repinned }), /routes may include only/)
})

test('rejects Pages Functions even next to the pinned Worker', t => {
  const root = fixture(t)
  mkdirSync(join(root, 'functions'))
  rejects(root, /functions \(Pages Functions are never admitted\)/)
  rejects(root, /functions/, { sourceOnly: true })
  const workerFree = fixture(t, { worker: null, routes: null })
  mkdirSync(join(workerFree, 'functions'))
  rejects(workerFree, /Pages Functions/)
})

test('rejects a one-byte change in the source or the built Worker', t => {
  const changed = Buffer.from(committed.worker)
  changed[changed.length - 1] ^= 1
  rejects(fixture(t, { worker: changed, distWorker: committed.worker }), /public\/_worker\.js sha256 .* does not match/)
  rejects(fixture(t, { distWorker: changed }), /dist\/_worker\.js sha256 .* does not match/)
  rejects(fixture(t, { worker: changed, dist: false }), /public\/_worker\.js sha256/, { sourceOnly: true })
})

test('rejects an expired pin, a past date, and an expiry more than 90 days away', t => {
  rejects(fixture(t), /pin expired at 2027-03-15T00:00:00Z/, { now: new Date('2027-03-15T00:00:00Z') })
  rejects(fixture(t, { pin: { ...committed.pin, expires: '2026-09-01' } }), /pin expired at 2026-09-01/)
  rejects(fixture(t, { pin: { ...committed.pin, expires: '2027-06-01' } }), /more than 90 days away/)
  rejects(fixture(t, { pin: { ...committed.pin, expires: '2026-13-01' } }), /expires must be an ISO date/)
  rejects(fixture(t, { pin: { ...committed.pin, expires: '2027-03-15T12:00:00Z' } }), /expires must be an ISO date/)
})

test('the pin ends exactly at UTC midnight and its 90-day limit counts from the deploy clock', t => {
  const root = fixture(t)
  const expiresAt = Date.parse(`${committed.pin.expires}T00:00:00.000Z`)
  const ninetyDays = 90 * 24 * 60 * 60 * 1000
  const admits = ms => assert.equal(assertEdgeFreezeStructural(root, { now: new Date(ms) }).admitted.expires, committed.pin.expires)
  admits(expiresAt - 1)
  rejects(root, new RegExp(`pin expired at ${escape(committed.pin.expires)}T00:00:00Z`), { now: new Date(expiresAt) })
  // A renewal is admitted from exactly 90 days before its expiry, and refused one millisecond earlier.
  admits(expiresAt - ninetyDays)
  rejects(root, /more than 90 days away/, { now: new Date(expiresAt - ninetyDays - 1) })
})

test('requires _routes.json in public/ and dist/ to be the exact pinned bytes', t => {
  const notExact = dir => new RegExp(`${dir}/_routes\\.json is not byte-for-byte JSON\\.stringify\\(pinned routes\\) plus a newline`)
  rejects(fixture(t, { routes: BROAD_ROUTES }), notExact('public'))
  rejects(fixture(t, { distRoutes: '{"version":1,"include":["/v1/account/*"],"exclude":[]}\n' }), notExact('dist'))
  rejects(fixture(t, { routes: '{"version":1,"include":["/v1/billing/*","/v1/account/*"],"exclude":[]}\n' }), notExact('public'))
  rejects(fixture(t, { routes: '{"version":1,"include":["/v1/account/*","/v1/billing/*"],"exclude":[],"extra":1}\n' }), notExact('public'))
  rejects(fixture(t, { routes: null }), /public\/_routes\.json is missing/)
  rejects(fixture(t, { routes: 'not json' }), notExact('public'))
  rejects(fixture(t, { worker: null }), /public\/_routes\.json without an admitted _worker\.js/, { sourceOnly: true })
})

test('rejects _routes.json that parses to the pinned routes but is not the pinned bytes', t => {
  // Duplicate keys parse to the pinned object (the last key wins), yet wrangler uploads these raw bytes.
  const duplicateKey = '{"version":1,"include":["/v1/*"],"include":["/v1/account/*","/v1/billing/*"],"exclude":[]}\n'
  const reformatted = `${JSON.stringify(committed.pin.routes, null, 2)}\n`
  const reordered = '{"include":["/v1/account/*","/v1/billing/*"],"exclude":[],"version":1}\n'
  const noNewline = JSON.stringify(committed.pin.routes)
  const crlf = `${JSON.stringify(committed.pin.routes)}\r\n`
  for (const routes of [duplicateKey, reformatted, reordered, noNewline, crlf]) {
    assert.deepEqual(JSON.parse(routes), committed.pin.routes, routes)
    rejects(fixture(t, { routes, distRoutes: routes }), /public\/_routes\.json is not byte-for-byte/)
    rejects(fixture(t, { distRoutes: routes }), /dist\/_routes\.json is not byte-for-byte/)
  }
})

test('rejects wrangler config and its deploy redirect in streampulse-web/ or any parent, worker or not', t => {
  assert.deepEqual(WRANGLER_CONFIG_FILES, ['wrangler.json', 'wrangler.jsonc', 'wrangler.toml', '.wrangler/deploy/config.json'])
  for (const name of WRANGLER_CONFIG_FILES) {
    const bindings = name.endsWith('.toml') ? '[[kv_namespaces]]\nbinding = "EDGE"\n' : '{"kv_namespaces":[{"binding":"EDGE"}]}'
    for (const options of [{}, { worker: null, routes: null }]) {
      const root = fixture(t, options)
      mkdirSync(dirname(join(root, name)), { recursive: true })
      writeFileSync(join(root, name), bindings)
      rejects(root, new RegExp(`${escape(name)} \\(wrangler config and bindings are never admitted\\)`))
      rejects(root, /wrangler config/, { sourceOnly: true })
    }
    const nested = fixture(t, { nested: true })
    mkdirSync(dirname(join(nested, '..', name)), { recursive: true })
    writeFileSync(join(nested, '..', name), bindings)
    rejects(nested, new RegExp(`\\.\\./${escape(name)} \\(wrangler config`))
  }
})

test('rejects any other Worker or routes entry', t => {
  const extraModule = fixture(t)
  writeFileSync(join(extraModule, 'public/_worker.mjs'), BROAD_WORKER)
  rejects(extraModule, /public\/_worker\.mjs \(only a single _worker\.js file can be admitted\)/)
  const directory = fixture(t, { distWorker: null })
  mkdirSync(join(directory, 'dist/_worker.js'))
  writeFileSync(join(directory, 'dist/_worker.js/index.js'), BROAD_WORKER)
  rejects(directory, /dist\/_worker\.js is not a regular file/)
  const extraRoutes = fixture(t)
  writeFileSync(join(extraRoutes, 'dist/_routes.backup.json'), BROAD_ROUTES)
  rejects(extraRoutes, /dist\/_routes\.backup\.json/)
})

test('rejects a missing, malformed, or extended pin', t => {
  rejects(fixture(t, { pin: null }), /public\/_worker\.js, dist\/_worker\.js has no edge-freeze-exception\.json pin/)
  rejects(fixture(t, { pin: '{' }), /edge-freeze-exception\.json is not valid JSON/)
  rejects(fixture(t, { pin: { ...committed.pin, bypass: true } }), /must contain exactly approval, expires, routes, sha256/)
  rejects(fixture(t, { pin: { ...committed.pin, sha256: committed.pin.sha256.toUpperCase() } }), /sha256 must be 64 lowercase hex/)
  rejects(fixture(t, { pin: { ...committed.pin, approval: ' ' } }), /approval must be a non-empty reference/)
  rejects(fixture(t, { pin: { ...committed.pin, routes: { ...committed.pin.routes, version: 2 } } }), /routes must be a _routes\.json object/)
})

test('edge paths cover the Worker, routes, pin, gate, deploy script, Functions, and wrangler config', () => {
  assert.deepEqual(EDGE_PATHS, [
    'public/_worker.js', 'public/_routes.json', 'edge-freeze-exception.json', 'pages-migration-approval.json',
    'scripts/check-edge-freeze.mjs', 'scripts/pages-deploy-prod.mjs', 'functions',
    'wrangler.json', 'wrangler.jsonc', 'wrangler.toml', '.wrangler/deploy/config.json',
  ])
})

test('has no environment-variable or CLI bypass, and the deploy runs every edge check before uploading', t => {
  const gate = readFileSync(join(webRoot, 'scripts/check-edge-freeze.mjs'), 'utf8')
  assert.match(gate, /Object\.keys\(process\.env\)/)
  assert.doesNotMatch(gate, /process\.env\[|process\.env\./)
  assert.doesNotMatch(gate, /process\.argv\[[2-9]\]/)
  const root = fixture(t, { worker: BROAD_WORKER })
  for (const name of ['EDGE_FREEZE_BYPASS', 'ALLOW_DIRTY_PAGES_DEPLOY', 'ALLOW_EDGE_WORKER']) process.env[name] = '1'
  t.after(() => { for (const name of ['EDGE_FREEZE_BYPASS', 'ALLOW_DIRTY_PAGES_DEPLOY', 'ALLOW_EDGE_WORKER']) delete process.env[name] })
  rejects(root, /does not match the pinned/)

  const deploy = readFileSync(join(webRoot, 'scripts/pages-deploy-prod.mjs'), 'utf8')
  const build = deploy.indexOf("run('npx', ['vite', 'build'], buildEnv)")
  const fullGate = deploy.indexOf('assertEdgeFreeze(webRoot))')
  const upload = deploy.indexOf('run(localWrangler, deployArgs,')
  assert.ok(deploy.includes('assertEdgeFreeze(webRoot, { sourceOnly: true })'))
  assert.ok(fullGate > build, 'full gate runs after the build')
  assert.ok(fullGate > 0 && fullGate < upload, 'full gate runs before wrangler uploads dist/')
  const sourceChecks = [...deploy.matchAll(/edgeCheck\(\(\) => assertDeploySourceIsOriginMaster\(webRoot\)\)/g)].map(match => match.index)
  assert.equal(sourceChecks.length, 2, 'the origin/master check runs before the build and again before upload')
  assert.ok(sourceChecks[0] > deploy.indexOf('\nassertCleanGitTree()\n') && sourceChecks[0] < build)
  assert.ok(sourceChecks[1] > fullGate && sourceChecks[1] < upload)
  const targetChecks = [...deploy.matchAll(/requireApexTargetForWorker\((sourceGate|builtGate), projectName\)/g)].map(match => match.index)
  assert.equal(targetChecks.length, 2)
  assert.ok(targetChecks[0] < build && targetChecks[1] > fullGate && targetChecks[1] < upload)
  const target = deploy.slice(deploy.indexOf('function requireApexTargetForWorker'), deploy.indexOf('const sourceGate'))
  assert.match(target, /if \(project === MIGRATION_PAGES_PROJECT\) edgeCheck\(\(\) => assertRemotePolicyFresh\(webRoot\)\)/)
  assert.match(target, /edgeCheck\(\(\) => assertApexTargetForWorker\(gate, project, webRoot\)\)/)
  assert.ok(target.indexOf('assertRemotePolicyFresh(webRoot)') < target.indexOf('assertApexTargetForWorker(gate, project, webRoot)'))
  assert.doesNotMatch(target, /ALLOW_DIRTY|\$\{process\.env/)
  const productionChecks = [...deploy.matchAll(/edgeCheck\(\(\) => assertProductionPagesTarget\(\)\)/g)].map(match => match.index)
  assert.equal(productionChecks.length, 2)
  assert.ok(productionChecks[0] < deploy.indexOf("await import('vite')"))
  assert.ok(productionChecks[0] < deploy.indexOf('checkProductionBuildEnv(productionEnv)'))
  assert.ok(productionChecks[1] > build && productionChecks[1] < upload)
  assert.match(deploy, /const projectName = productionTarget\.project/)
  assert.match(deploy, /run\(localWrangler, deployArgs, \{ CLOUDFLARE_ACCOUNT_ID: uploadTarget\.account \}\)/)
  assert.doesNotMatch(deploy, /\|\| APEX_PAGES_PROJECT|wrangler may select the wrong account/)
})

test('migration policy freshness rejects absent, malformed or stale authority heads', () => {
  const head = 'a'.repeat(40)
  assert.doesNotThrow(() => assertFreshPolicyHead(head, head))
  for (const [local, remote] of [['', head], [head, ''], [head, 'b'.repeat(40)], [head, head.toUpperCase()], [head, `${head}\n`]]) {
    assert.throws(() => assertFreshPolicyHead(local, remote), /must match the current canonical remote head/)
  }
})

test('remote policy lookup fails closed offline without revealing lookup errors', t => {
  const f = mergedApprovalFixture(t)
  let calls = 0
  assert.doesNotThrow(() => checkRemotePolicyFresh(f.web, () => { calls++; return { status: 0, stdout: `${f.revision}\n` } }))
  assert.equal(calls, 1)
  for (const response of [{ status: 1, stderr: 'synthetic-private-error' }, { error: new Error('synthetic-private-error') }, null]) {
    assert.throws(() => checkRemotePolicyFresh(f.web, () => response), error => {
      assert.match(error.message, /cannot verify the current canonical SDLC policy head/)
      assert.doesNotMatch(error.message, /synthetic-private-error/)
      return true
    })
  }
  assert.throws(() => checkRemotePolicyFresh(f.web, () => { throw new Error('synthetic-private-error') }), error => {
    assert.match(error.message, /cannot verify the current canonical SDLC policy head/)
    assert.doesNotMatch(error.message, /synthetic-private-error/)
    return true
  })
  for (const stdout of ['', 'not-a-sha', 'b'.repeat(40)]) {
    assert.throws(() => checkRemotePolicyFresh(f.web, () => ({ status: 0, stdout })), /must match the current canonical remote head/)
  }
})

test('migration policy lookup requires an unambiguous runtime token without making a request when missing', t => {
  const f = mergedApprovalFixture(t)
  const names = ['GH_TOKEN', 'GITHUB_TOKEN']
  const previous = names.map(name => [name, Object.hasOwn(process.env, name), process.env[name]])
  try {
    for (const name of names) delete process.env[name]
    assert.throws(() => assertRemotePolicyFresh(f.web), /cannot verify the current canonical SDLC policy head/)
    process.env.GH_TOKEN = 'synthetic whitespace'
    assert.throws(() => assertRemotePolicyFresh(f.web), /cannot verify the current canonical SDLC policy head/)
    process.env.GH_TOKEN = 'synthetic-first'
    process.env.GITHUB_TOKEN = 'synthetic-second'
    assert.throws(() => assertRemotePolicyFresh(f.web), /cannot verify the current canonical SDLC policy head/)
  } finally {
    for (const [name, existed, value] of previous) { if (existed) process.env[name] = value; else delete process.env[name] }
  }
  assert.equal(selectPolicyToken({ GH_TOKEN: 'synthetic', GITHUB_TOKEN: 'synthetic' }), 'synthetic')
  assert.equal(selectPolicyToken({ GITHUB_TOKEN: 'synthetic' }), 'synthetic')
  assert.equal(selectPolicyToken({ GH_TOKEN: '', GITHUB_TOKEN: 'synthetic' }), 'synthetic')
  assert.equal(selectPolicyToken({ GH_TOKEN: 'first', GITHUB_TOKEN: 'second' }), null)
  assert.equal(selectPolicyToken({ GH_TOKEN: 'has whitespace' }), null)
})

test('an admitted Pages Worker requires matching operator-supplied migration account values', t => {
  const worker = { admitted: {} }
  const source = 'streampulse-web'
  const destination = 'streampulse-main'
  const account = 'a'.repeat(32)
  const other = 'b'.repeat(32)
  const env = { CLOUDFLARE_ACCOUNT_ID: account, PAGES_DEPLOY_EXPECTED_ACCOUNT_ID: account }

  assert.doesNotThrow(() => assertApexTargetForWorker({ admitted: null }, 'other', webRoot, {}))
  assert.throws(() => assertApexTargetForWorker({ admitted: null }, destination, webRoot, env), /requires the approved Pages Worker/)
  assert.throws(() => assertApexTargetForWorker(worker, source, webRoot, {}), /CLOUDFLARE_ACCOUNT_ID/)
  assert.doesNotThrow(() => assertApexTargetForWorker(worker, source, webRoot, env))
  assert.throws(() => assertApexTargetForWorker(worker, 'other', webRoot, env), /approved apex project/)
  assert.throws(() => assertApexTargetForWorker(worker, destination, webRoot, {}), /CLOUDFLARE_ACCOUNT_ID/)
  assert.throws(() => assertApexTargetForWorker(worker, destination, webRoot, { CLOUDFLARE_ACCOUNT_ID: account }), /requires a matching/)
  assert.throws(() => assertApexTargetForWorker(worker, destination, webRoot, { ...env, PAGES_DEPLOY_EXPECTED_ACCOUNT_ID: other }), /requires a matching/)
  assert.throws(() => assertApexTargetForWorker(worker, destination, webRoot, { ...env, CLOUDFLARE_ACCOUNT_ID: 'invalid' }), /requires a matching/)
  const missingPinRoot = mkdtempSync(join(tmpdir(), 'pulse-missing-migration-pin-'))
  t.after(() => rmSync(missingPinRoot, { recursive: true, force: true }))
  assert.throws(() => assertApexTargetForWorker(worker, destination, missingPinRoot, env), /requires pages-migration-approval.json/)
})

function addMigrationApproval(f, overrides = {}, { merged = true } = {}) {
  const policy = { version: 1, status: 'approved', project: 'streampulse-main', workerSha256: committed.pin.sha256, routes: committed.pin.routes, expires: committed.pin.expires, ...overrides }
  const document = `# Synthetic migration policy\n\n\`\`\`pages-migration-approval-json\n${JSON.stringify(policy)}\n\`\`\`\n`
  mkdirSync(dirname(join(f.sdlc, MIGRATION_APPROVAL_DOCUMENT)), { recursive: true })
  writeFileSync(join(f.sdlc, MIGRATION_APPROVAL_DOCUMENT), document)
  f.fixtureGit(f.sdlc, 'add', MIGRATION_APPROVAL_DOCUMENT)
  f.fixtureGit(f.sdlc, 'commit', '--quiet', '-m', 'synthetic migration approval')
  const revision = f.fixtureGit(f.sdlc, 'rev-parse', 'HEAD')
  if (merged) f.fixtureGit(f.sdlc, 'update-ref', 'refs/remotes/origin/master', revision)
  writeFileSync(join(f.web, MIGRATION_EXCEPTION_FILE), JSON.stringify({ approval: `streampulse-sdlc@${revision}:${MIGRATION_APPROVAL_DOCUMENT}` }))
  return { revision, document }
}

test('migration target fails closed until an independent immutable merged policy matches the existing relay', t => {
  const account = 'a'.repeat(32)
  const env = { CLOUDFLARE_ACCOUNT_ID: account, PAGES_DEPLOY_EXPECTED_ACCOUNT_ID: account }
  const f = mergedApprovalFixture(t)
  const gate = assertEdgeFreeze(f.web, { now })
  assert.doesNotThrow(() => assertApexTargetForWorker(gate, 'streampulse-web', f.web, env))
  assert.throws(() => assertApexTargetForWorker(gate, 'streampulse-main', f.web, env), /requires pages-migration-approval.json/)
  writeFileSync(join(f.web, MIGRATION_EXCEPTION_FILE), JSON.stringify({ approval: 'draft approval', bypass: true }))
  assert.throws(() => assertApexTargetForWorker(gate, 'streampulse-main', f.web, env), /must contain exactly an approval reference/)
  writeFileSync(join(f.web, MIGRATION_EXCEPTION_FILE), JSON.stringify({ approval: 'draft approval' }))
  assert.throws(() => assertApexTargetForWorker(gate, 'streampulse-main', f.web, env), /immutable merged streampulse-sdlc document/)
  const { document } = addMigrationApproval(f)
  assert.doesNotThrow(() => assertApexTargetForWorker(gate, 'streampulse-main', f.web, env))
  writeFileSync(join(f.sdlc, MIGRATION_APPROVAL_DOCUMENT), 'uncommitted working-tree changes are not authority')
  assert.doesNotThrow(() => assertApexTargetForWorker(gate, 'streampulse-main', f.web, env))
  writeFileSync(join(f.sdlc, MIGRATION_APPROVAL_DOCUMENT), document + '\nSuperseded\n')
  f.fixtureGit(f.sdlc, 'commit', '--quiet', '-am', 'supersede migration policy')
  f.fixtureGit(f.sdlc, 'update-ref', 'refs/remotes/origin/master', 'HEAD')
  assert.throws(() => assertApexTargetForWorker(gate, 'streampulse-main', f.web, env), /superseded on SDLC origin\/master/)
  assert.doesNotThrow(() => assertApexTargetForWorker(gate, 'streampulse-web', f.web, env))
})

test('migration target rejects unmerged, draft, mismatched or widened migration policies', t => {
  const account = 'a'.repeat(32)
  const env = { CLOUDFLARE_ACCOUNT_ID: account, PAGES_DEPLOY_EXPECTED_ACCOUNT_ID: account }
  const unmerged = mergedApprovalFixture(t)
  const gate = assertEdgeFreeze(unmerged.web, { now })
  addMigrationApproval(unmerged, {}, { merged: false })
  assert.throws(() => assertApexTargetForWorker(gate, 'streampulse-main', unmerged.web, env), /not merged into SDLC origin\/master/)
  for (const policy of [{ status: 'draft' }, { project: 'other' }, { version: 2 }, { workerSha256: 'b'.repeat(64) }, { expires: '2027-03-14' }, { routes: { ...committed.pin.routes, include: ['/v1/account/*'] } }, { bypass: true }]) {
    const f = mergedApprovalFixture(t)
    const admitted = assertEdgeFreeze(f.web, { now })
    addMigrationApproval(f, policy)
    assert.throws(() => assertApexTargetForWorker(admitted, 'streampulse-main', f.web, env), /must approve only|does not bind the exact/)
  }
})

test('each approval reference must cite its own policy document', t => {
  const account = 'a'.repeat(32)
  const env = { CLOUDFLARE_ACCOUNT_ID: account, PAGES_DEPLOY_EXPECTED_ACCOUNT_ID: account }
  const f = mergedApprovalFixture(t)
  const { revision } = addMigrationApproval(f)
  const gate = assertEdgeFreeze(f.web, { now })
  assert.doesNotThrow(() => assertApexTargetForWorker(gate, 'streampulse-main', f.web, env))
  writeFileSync(join(f.web, MIGRATION_EXCEPTION_FILE), JSON.stringify({ approval: `streampulse-sdlc@${revision}:${APPROVAL_DOCUMENT}` }))
  assert.throws(() => assertApexTargetForWorker(gate, 'streampulse-main', f.web, env), /immutable merged streampulse-sdlc document/)
  writeFileSync(join(f.web, EXCEPTION_FILE), JSON.stringify({ ...f.pin, approval: `streampulse-sdlc@${revision}:${MIGRATION_APPROVAL_DOCUMENT}` }))
  assert.throws(() => assertEdgeFreeze(f.web, { now }), /immutable merged streampulse-sdlc document/)
})

test('a renewal is refused until SDLC merges it and both references cite that merge', t => {
  const account = 'a'.repeat(32)
  const env = { CLOUDFLARE_ACCOUNT_ID: account, PAGES_DEPLOY_EXPECTED_ACCOUNT_ID: account }
  const previous = '2026-12-24'
  const renewed = committed.pin.expires
  assert.notEqual(previous, renewed)
  const f = mergedApprovalFixture(t, { expires: previous })
  const edgeOld = f.revision
  const { revision: migrationOld, document: migrationDocument } = addMigrationApproval(f, { expires: previous })
  const setPins = (expires, edgeRevision, migrationRevision) => {
    writeFileSync(join(f.web, EXCEPTION_FILE), JSON.stringify({ ...committed.pin, expires, approval: `streampulse-sdlc@${edgeRevision}:${APPROVAL_DOCUMENT}` }))
    writeFileSync(join(f.web, MIGRATION_EXCEPTION_FILE), JSON.stringify({ approval: `streampulse-sdlc@${migrationRevision}:${MIGRATION_APPROVAL_DOCUMENT}` }))
  }
  const edge = () => assertEdgeFreeze(f.web, { now })
  const migration = () => assertApexTargetForWorker(assertEdgeFreezeStructural(f.web, { now }), 'streampulse-main', f.web, env)
  const fresh = head => checkRemotePolicyFresh(f.web, () => ({ status: 0, stdout: `${head}\n` }))

  // The old pair is deployable today.
  setPins(previous, edgeOld, migrationOld)
  edge(); migration()

  // The Pulse change alone (new expiry, old references) is refused at once.
  setPins(renewed, edgeOld, migrationOld)
  assert.throws(edge, /approval document does not bind the exact/)
  assert.throws(migration, /migration approval document does not bind the exact/)

  // One SDLC commit renews both documents; until origin/master contains it, it is no authority.
  writeFileSync(join(f.sdlc, APPROVAL_DOCUMENT), f.document.replace(`"expires":"${previous}"`, `"expires":"${renewed}"`))
  writeFileSync(join(f.sdlc, MIGRATION_APPROVAL_DOCUMENT), migrationDocument.replace(`"expires":"${previous}"`, `"expires":"${renewed}"`))
  f.fixtureGit(f.sdlc, 'commit', '--quiet', '-am', 'renew both policies')
  const renewal = f.fixtureGit(f.sdlc, 'rev-parse', 'HEAD')
  setPins(renewed, renewal, renewal)
  assert.throws(edge, /not merged into SDLC origin\/master/)
  assert.throws(migration, /not merged into SDLC origin\/master/)

  // Window (a): SDLC merged while Pulse still cites the old pair, so both old references are superseded.
  f.fixtureGit(f.sdlc, 'update-ref', 'refs/remotes/origin/master', renewal)
  setPins(previous, edgeOld, migrationOld)
  assert.throws(edge, /superseded on SDLC origin\/master/)
  assert.throws(migration, /superseded on SDLC origin\/master/)
  setPins(renewed, renewal, migrationOld)
  edge()
  assert.throws(migration, /superseded on SDLC origin\/master/)

  // Both references on the merged commit: admitted and fresh.
  setPins(renewed, renewal, renewal)
  assert.equal(edge().admitted.expires, renewed)
  migration()
  fresh(renewal)

  // Window (b): a deploy machine whose canonical SDLC checkout has not fetched the merge.
  f.fixtureGit(f.sdlc, 'update-ref', 'refs/remotes/origin/master', migrationOld)
  assert.throws(edge, /not merged into SDLC origin\/master/)
  assert.throws(migration, /not merged into SDLC origin\/master/)
  assert.throws(() => fresh(renewal), /must match the current canonical remote head/)
})

test('deploy source must be a fresh origin/master with byte-identical edge files', t => {
  const top = mkdtempSync(join(tmpdir(), 'pulse-edge-source-'))
  t.after(() => rmSync(top, { recursive: true, force: true }))
  // Hermetic git: no user or system config (hooks, signing, aliases) reaches the throwaway fixture repos.
  writeFileSync(join(top, 'gitconfig'), '')
  const hermetic = {
    GIT_CONFIG_GLOBAL: join(top, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
    GIT_COMMITTER_NAME: 'fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
  }
  const saved = Object.fromEntries(Object.keys(hermetic).map(name => [name, process.env[name]]))
  Object.assign(process.env, hermetic)
  t.after(() => {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
  })
  const git = (cwd, ...args) => {
    const result = spawnSync('git', args, { cwd, encoding: 'utf8' })
    assert.equal(result.status, 0, `git ${args.join(' ')}: ${result.stderr}`)
    return result.stdout.trim()
  }
  const origin = join(top, 'origin.git')
  const work = join(top, 'work')
  const web = join(work, 'streampulse-web')
  git(top, 'init', '--quiet', '--bare', '--initial-branch=master', origin)
  git(top, 'init', '--quiet', '--initial-branch=master', work)
  mkdirSync(join(web, 'public'), { recursive: true })
  writeFileSync(join(web, 'public/_worker.js'), committed.worker)
  writeFileSync(join(web, 'public/_routes.json'), committed.routes)
  writeFileSync(join(web, EXCEPTION_FILE), JSON.stringify(committed.pin, null, 2))
  writeFileSync(join(work, '.gitignore'), 'wrangler.toml\n')
  git(work, 'add', '-A')
  git(work, 'commit', '--quiet', '-m', 'fixture')
  git(work, 'remote', 'add', 'origin', origin)
  git(work, 'push', '--quiet', 'origin', 'master')
  assert.equal(assertDeploySourceIsOriginMaster(web).head, git(work, 'rev-parse', 'HEAD'))
  const refuses = detail => assert.throws(() => assertDeploySourceIsOriginMaster(web), error => {
    assert.match(error.message, /^EDGE_DEPLOY_SOURCE_REJECTED: /)
    assert.match(error.message, detail)
    return true
  })

  // A locally committed Worker plus a matching new pin is not origin/master.
  const changed = Buffer.concat([committed.worker, Buffer.from('// local\n')])
  writeFileSync(join(web, 'public/_worker.js'), changed)
  writeFileSync(join(web, EXCEPTION_FILE), JSON.stringify({ ...committed.pin, sha256: sha256(changed) }, null, 2))
  git(work, 'commit', '--quiet', '-am', 'local re-pin')
  refuses(/HEAD [0-9a-f]{40} is not origin\/master [0-9a-f]{40}/)
  git(work, 'reset', '--quiet', '--hard', 'refs/remotes/origin/master')
  assertDeploySourceIsOriginMaster(web)

  // assume-unchanged hides the edit from git status and git diff; the byte comparison does not.
  git(work, 'update-index', '--assume-unchanged', 'streampulse-web/public/_worker.js')
  writeFileSync(join(web, 'public/_worker.js'), changed)
  assert.equal(git(work, 'status', '--porcelain'), '')
  refuses(/public\/_worker\.js content differs from origin\/master/)
  git(work, 'update-index', '--no-assume-unchanged', 'streampulse-web/public/_worker.js')
  refuses(/uncommitted edge files/)
  git(work, 'checkout', '--quiet', '--', 'streampulse-web/public/_worker.js')

  // Staged edits, untracked wrangler config, and ignored wrangler config are refused too.
  writeFileSync(join(web, 'public/_routes.json'), BROAD_ROUTES)
  git(work, 'add', 'streampulse-web/public/_routes.json')
  refuses(/uncommitted edge files/)
  git(work, 'reset', '--quiet', '--hard', 'refs/remotes/origin/master')
  writeFileSync(join(web, MIGRATION_EXCEPTION_FILE), '{}')
  refuses(/uncommitted edge files/)
  rmSync(join(web, MIGRATION_EXCEPTION_FILE))
  writeFileSync(join(web, 'wrangler.json'), '{}')
  refuses(/uncommitted edge files/)
  rmSync(join(web, 'wrangler.json'))
  writeFileSync(join(web, 'wrangler.toml'), '[vars]\n')
  assert.equal(git(work, 'status', '--porcelain'), '', 'wrangler.toml is ignored in the fixture')
  refuses(/wrangler\.toml exists locally but not on origin\/master/)
  rmSync(join(web, 'wrangler.toml'))
  assert.equal(assertDeploySourceIsOriginMaster(web).head, git(work, 'rev-parse', 'refs/remotes/origin/master'))
})
