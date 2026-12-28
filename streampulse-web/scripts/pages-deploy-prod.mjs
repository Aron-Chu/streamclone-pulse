#!/usr/bin/env node
/**
 * Production Cloudflare Pages deploy for streampulse.stream.
 *
 * Auth: CLOUDFLARE_API_TOKEN **or** logged-in wrangler OAuth (`wrangler login`).
 *
 * Target: explicitly set CLOUDFLARE_PAGES_PROJECT=streampulse-main,
 * CLOUDFLARE_ACCOUNT_ID and independently verified PAGES_DEPLOY_EXPECTED_ACCOUNT_ID.
 * Both account values must match the reviewed account digest. No account ID is
 * stored or logged. There is no default project or missing-account warning path.
 * The target still requires its own runtime bindings and release approval.
 * The migration policy freshness check requires GH_TOKEN or GITHUB_TOKEN at
 * runtime with read access to the private control-plane repository. Supply it
 * through an approved secret source; do not put its value in files or logs.
 * The hosted-route smoke checks the canonical apex after an approved upload.
 *
 * Refuses to build unless every production input in pages-deploy-env.mjs is set
 * and well formed: VITE_SENTRY_DSN, VITE_POSTHOG_PROJECT_TOKEN,
 * VITE_TURNSTILE_SITE_KEY and VITE_PUBLIC_DISCORD_INVITE_URL (from the shell or a
 * .env.production file). Each can be waived on purpose with its own
 * PAGES_DEPLOY_ALLOW_NO_{SENTRY,POSTHOG,TURNSTILE,DISCORD}=1, which is printed
 * loudly. Only names are printed, never values.
 *
 * With VITE_SENTRY_DSN it also requires SENTRY_AUTH_TOKEN, SENTRY_ORG (default
 * streampulse), SENTRY_PROJECT (default streampulse-portal), uploads hidden
 * source maps via @sentry/vite-plugin, then deletes *.map from dist.
 *
 * Build uses VITE_BACKEND_URL when set; defaults to hosted API.
 * Portal release is always streampulse-portal@<full git SHA>.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, unlinkSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { verifyHostedAnalyticsRoutes, verifyHostedAccountRoutes } from './hosted-analytics-route-smoke.mjs'
import { MIGRATION_PAGES_PROJECT, assertProductionPagesTarget, assertApexTargetForWorker, assertDeploySourceIsOriginMaster, assertEdgeFreeze, assertRemotePolicyFresh, describeEdgeFreeze } from './check-edge-freeze.mjs'
import { checkProductionBuildEnv, describeWaivedInputs } from './pages-deploy-env.mjs'
import { assertEveryChunkHasDebugId } from './check-sentry-debug-ids.mjs'
import { localOnlyDeployBlockers, readBuildPilot } from './recap-pilot.mjs'
import { emotePagePaths, localDataPageBlockers, readDataPages } from './data-pages.mjs'
import { builtPageBlockers } from './published-pages.mjs'
import { localSnapshotBlockers } from './emote-snapshot.mjs'

const root = dirname(fileURLToPath(import.meta.url))
const webRoot = join(root, '..')
const repoRoot = join(webRoot, '..')

// A local demo build (made-up streamers or emote numbers) never ships. Checked again right before the upload,
// when dist must also still be exactly what this build wrote.
function refuseLocalDrafts(stage, built = () => []) {
  const blockers = [...localOnlyDeployBlockers(webRoot), ...localSnapshotBlockers(webRoot), ...localDataPageBlockers(webRoot), ...built()]
  if (blockers.length === 0) return
  console.error(`pages:deploy:prod refuses to deploy local drafts (${stage}):`)
  for (const blocker of blockers) console.error(`  - ${blocker}`)
  process.exit(1)
}

// Fail before build inputs, remote policy checks, builds or uploads. A legacy
// default project name now identifies the secondary app in the new account.
const productionTarget = edgeCheck(() => assertProductionPagesTarget())
refuseLocalDrafts('before the build')
const projectName = productionTarget.project
const { loadEnv } = await import('vite')

// After target validation, before a build: a production build without these
// inputs silently drops error reporting, analytics, the form's bot check or the
// Discord links. What the production Vite build will see is any .env.production
// file overridden by the shell. Names only; values are never printed.
const productionEnv = { ...process.env, ...loadEnv('production', webRoot, ['VITE_']) }
const inputCheck = checkProductionBuildEnv(productionEnv)
if (inputCheck.errors.length > 0) {
  console.error('pages:deploy:prod refuses to build production without its build inputs:')
  for (const error of inputCheck.errors) console.error(`  - ${error}`)
  process.exit(1)
}
for (const line of describeWaivedInputs(inputCheck.waived)) console.warn(line)

// No environment override: an edge architecture exception needs explicit review.
// The source check fails fast; the full check on the built dist/ runs again
// immediately before the upload.
function edgeCheck(check) {
  try {
    return check()
  } catch (error) {
    console.error(`pages:deploy:prod: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  }
}

// An admitted Worker needs an explicit account and an approved apex project.
// The migration target requires a separately verified matching account value.
// No account value is printed.
function requireApexTargetForWorker(gate, project) {
  if (project === MIGRATION_PAGES_PROJECT) edgeCheck(() => assertRemotePolicyFresh(webRoot))
  edgeCheck(() => assertApexTargetForWorker(gate, project, webRoot))
}

const sourceGate = edgeCheck(() => assertEdgeFreeze(webRoot, { sourceOnly: true }))
console.log(describeEdgeFreeze(sourceGate))
const localWrangler = join(
  webRoot,
  process.platform === 'win32' ? 'node_modules/.bin/wrangler.cmd' : 'node_modules/.bin/wrangler',
)

const backendUrl = process.env.VITE_BACKEND_URL?.trim() || 'https://api.streampulse.stream'
if (!backendUrl.includes('api.streampulse.stream')) {
  console.error(`pages:deploy:prod requires VITE_BACKEND_URL=https://api.streampulse.stream (got ${backendUrl})`)
  process.exit(1)
}
requireApexTargetForWorker(sourceGate, projectName)

function run(cmd, args, env = {}) {
  const result = spawnSync(cmd, args, {
    cwd: webRoot,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, ...env },
  })
  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
}

function resolveGitSha() {
  const result = spawnSync('git', ['rev-parse', 'HEAD'], {
    cwd: repoRoot,
    encoding: 'utf8',
    shell: process.platform === 'win32',
  })
  if (result.status !== 0) {
    console.error('pages:deploy:prod could not resolve git SHA (git rev-parse HEAD)')
    process.exit(1)
  }
  const sha = (result.stdout || '').trim()
  if (!/^[0-9a-f]{40}$/i.test(sha)) {
    console.error(`pages:deploy:prod invalid git SHA: ${sha}`)
    process.exit(1)
  }
  return sha
}

function assertCleanGitTree() {
  const result = spawnSync('git', ['status', '--porcelain'], {
    cwd: repoRoot,
    encoding: 'utf8',
    shell: process.platform === 'win32',
  })
  if (result.status !== 0) {
    console.error('pages:deploy:prod could not inspect git status')
    process.exit(1)
  }
  if ((result.stdout || '').trim() && process.env.ALLOW_DIRTY_PAGES_DEPLOY !== '1') {
    console.error('pages:deploy:prod refuses a dirty tree; set ALLOW_DIRTY_PAGES_DEPLOY=1 to override')
    process.exit(1)
  }
}

function deleteMapFiles(dir) {
  if (!existsSync(dir)) return 0
  let n = 0
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    const st = statSync(p)
    if (st.isDirectory()) {
      n += deleteMapFiles(p)
    } else if (name.endsWith('.map')) {
      unlinkSync(p)
      n += 1
    }
  }
  return n
}

function countMapFiles(dir) {
  if (!existsSync(dir)) return 0
  let n = 0
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    const st = statSync(p)
    if (st.isDirectory()) n += countMapFiles(p)
    else if (name.endsWith('.map')) n += 1
  }
  return n
}

const sha = resolveGitSha()
const portalRelease = `streampulse-portal@${sha}`
const viteSentryDsn = productionEnv.VITE_SENTRY_DSN?.trim() || ''

console.log(`Deploying git SHA ${sha}`)
assertCleanGitTree()
// ALLOW_DIRTY_PAGES_DEPLOY never covers this: HEAD must be a freshly fetched
// origin/master and every edge path must match it by content.
edgeCheck(() => assertDeploySourceIsOriginMaster(webRoot))

console.log('Running production deploy gates')
run('npx', ['tsc', '--noEmit', '-p', 'tsconfig.json'])
run('npx', ['tsc', '--noEmit', '-p', 'tsconfig.test.json'])
run('npm', ['test', '--', '--reporter=dot'])
run('node', ['scripts/check-analytics-tailwind.mjs'])
run('node', ['scripts/check-analytics-routes-spa.mjs'])
run('node', ['scripts/check-analytics-links.mjs'])
run('node', ['scripts/check-analytics-overlap.mjs'])

const buildEnv = {
  VITE_BACKEND_URL: backendUrl,
  VITE_PORTAL_VERSION: portalRelease,
  SENTRY_RELEASE: portalRelease,
  SENTRY_ORG: process.env.SENTRY_ORG?.trim() || 'streampulse',
  SENTRY_PROJECT: process.env.SENTRY_PROJECT?.trim() || 'streampulse-portal',
}
if (viteSentryDsn) {
  buildEnv.VITE_SENTRY_DSN = viteSentryDsn
}

console.log(`Building with VITE_BACKEND_URL=${backendUrl}`)
console.log(`Portal release ${portalRelease}`)
// What `npm run build` gets from its prebuild hook, which a direct `npx vite build` skips:
// Prepare the recap manifests and freeze review eligibility through prerender and validation.
run('node', ['scripts/prepare-recap-pilot.mjs', '--build'])
run('npx', ['vite', 'build'], buildEnv)
run('node', ['scripts/prerender.mjs'])
run('node', ['scripts/check-public-pages.mjs'])
run('node', ['scripts/check-backend-url.mjs'])

// Ensure maps are gone from deploy artifact (plugin should already delete after upload).
const removed = deleteMapFiles(join(webRoot, 'dist'))
const remaining = countMapFiles(join(webRoot, 'dist'))
if (remaining > 0) {
  console.error(`pages:deploy:prod: ${remaining} .map files remain in dist after cleanup`)
  process.exit(1)
}
if (viteSentryDsn) {
  console.log(`Sentry source maps uploaded for ${portalRelease}; removed ${removed} local .map files`)
  // Every JS chunk, not only the entry; see check-sentry-debug-ids.mjs.
  try {
    console.log(assertEveryChunkHasDebugId(join(webRoot, 'dist', 'assets')))
  } catch (error) {
    console.error(`pages:deploy:prod: ${error instanceof Error ? error.message : String(error)}; refusing to deploy unresolvable stack traces`)
    process.exit(1)
  }
}

const hasApiToken = Boolean(process.env.CLOUDFLARE_API_TOKEN?.trim())
if (!hasApiToken) {
  console.warn(
    'pages:deploy:prod: CLOUDFLARE_API_TOKEN unset; using wrangler OAuth credentials (wrangler login)',
  )
}

// Production branch is `master` (not `main`) — `main` only updates preview alias.
// Wrangler 4+ reads CLOUDFLARE_ACCOUNT_ID from the environment; do not pass
// --account-id (removed from `pages deploy` and causes a hard failure).
refuseLocalDrafts('before the upload', () => builtPageBlockers(webRoot, { recaps: readBuildPilot(webRoot), emotePages: emotePagePaths(readDataPages(webRoot)) }))
const deployArgs = ['pages', 'deploy', 'dist', '--project-name', projectName, '--branch', 'master']
const uploadTarget = edgeCheck(() => assertProductionPagesTarget())

const builtGate = edgeCheck(() => assertEdgeFreeze(webRoot))
console.log(describeEdgeFreeze(builtGate))
requireApexTargetForWorker(builtGate, projectName)
edgeCheck(() => assertDeploySourceIsOriginMaster(webRoot))

console.log(`Deploying dist/ to Cloudflare Pages project ${projectName}`)
run(localWrangler, deployArgs, { CLOUDFLARE_ACCOUNT_ID: uploadTarget.account })

if (process.env.SKIP_HOSTED_ROUTE_SMOKE !== '1') {
  console.log('Verifying hosted analytics deep route')
  try {
    await verifyHostedAnalyticsRoutes()
    console.log('Verifying hosted account routes without redirects')
    await verifyHostedAccountRoutes()
  } catch (error) {
    console.error(`pages:deploy:prod: hosted route smoke failed: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  }
}
