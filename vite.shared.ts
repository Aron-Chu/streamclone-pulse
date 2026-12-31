import { relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import type { Plugin, UserConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { hasTwitchFollows, resolveExtensionTarget, resolveTwitchSignInStage } from './scripts/extension-target.mjs'
import { loadExtensionReleasePreview } from './scripts/release-preview.ts'

const root = fileURLToPath(new URL('.', import.meta.url))

export const extensionReleasePreview = loadExtensionReleasePreview(
  resolve(root, 'src/shared/release-notes.json'),
)

export const extensionTarget = resolveExtensionTarget()
export const isStoreBuild =
  extensionTarget === 'cws' || extensionTarget === 'edge' || extensionTarget === 'firefox'

function gitOutput(args: string[]): string {
  try {
    return execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return ''
  }
}

function worktreeDigest(): string {
  const hash = createHash('sha256')
  const status = gitOutput(['status', '--porcelain=v1', '--untracked-files=all', '--'])
  const diff = gitOutput(['diff', '--no-ext-diff', '--binary', 'HEAD', '--'])
  hash.update(status)
  hash.update('\0')
  hash.update(diff)
  hash.update('\0')

  // Status only identifies an untracked path, not later edits to that file.
  // Include untracked contents so a local build can never silently retain an
  // old runtime identity while chart support files change in place.
  const untracked = gitOutput(['ls-files', '--others', '--exclude-standard', '--'])
    .split(/\r?\n/)
    .filter(Boolean)
    .sort()
  for (const relativePath of untracked) {
    hash.update(relativePath)
    hash.update('\0')
    try {
      hash.update(readFileSync(resolve(root, relativePath)))
    } catch {
      // A file can disappear between git discovery and the read. The status
      // and diff still remain part of the identity for that build.
    }
    hash.update('\0')
  }
  return hash.digest('hex').slice(0, 8)
}

/**
 * Every local bundle carries a worktree-sensitive identity. The semantic
 * manifest version is intentionally not used here because several unpacked
 * validation builds can share it while containing different source.
 */
export const extensionBuildId = (() => {
  const explicit = process.env.STREAMPULSE_BUILD_ID?.trim()
  if (explicit) return explicit
  const commit = gitOutput(['rev-parse', '--short=12', 'HEAD']) || 'nogit'
  const status = gitOutput(['status', '--porcelain=v1', '--untracked-files=all', '--'])
  const state = status ? `dirty-${worktreeDigest()}` : 'clean'
  // Identical sources can produce both a signed-out build and one that
  // offers Twitch sign-in. Never report those as the same local runtime.
  const stage = resolveTwitchSignInStage(extensionTarget)
  return `dev-${commit}-${state}${stage === 'off' ? '' : `-twitch-${stage}`}`
})()

/** One React instance for overlay + @streampulse/pulse-charts (nested package react breaks hooks). */
export function extensionResolve() {
  return {
    dedupe: ['react', 'react-dom'],
    alias: {
      react: resolve(root, 'node_modules/react'),
      'react-dom': resolve(root, 'node_modules/react-dom'),
      // In-repo RPR-6 packages (src exports for Vite DX).
      // pulse-charts resolves to a curated extension surface so portal-only
      // chart machinery is never bundled into the content script.
      '@streampulse/pulse-core': resolve(root, 'packages/pulse-core/src/index.ts'),
      '@streampulse/pulse-charts': resolve(root, 'packages/pulse-charts/src/extension.ts'),
    },
  }
}

export const sharedOutput = {
  entryFileNames: '[name].js',
  chunkFileNames: 'chunks/[name].js',
  assetFileNames: 'assets/[name][extname]',
}

/**
 * What a hosted chunk takes from the content script instead of bundling it:
 * `host` is the global the content script fills before it asks for the chunk;
 * `packages` maps a package to its host key; `modules` maps a repo-relative
 * module path to the exports the chunk may import from it, each to its host key.
 */
export interface HostedChunkContract {
  host: string
  packages: Readonly<Record<string, string>>
  modules: Readonly<Record<string, Readonly<Record<string, string>>>>
}

/**
 * Hands a hosted chunk the content script's React and stateful modules instead
 * of bundling copies. A package becomes a read of the host object; each shared
 * module becomes a stand-in that exports only what the contract lists, so
 * importing anything else from it fails the build rather than reading
 * undefined at run time.
 */
export function hostedChunkPlugin({ host, packages, modules }: HostedChunkContract): Plugin {
  const virtual = `\0${host}:`
  const shared = (id: string) => {
    const path = relative(root, id.split('?')[0]).replaceAll('\\', '/')
    return Object.hasOwn(modules, path) ? path : undefined
  }
  return {
    name: `pulse-hosted-chunk:${host}`,
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (Object.hasOwn(packages, source)) return { id: source, external: true }
      if (source.startsWith(virtual) || !importer) return null
      const resolved = await this.resolve(source, importer, { ...options, skipSelf: true })
      const path = resolved && !resolved.external ? shared(resolved.id) : undefined
      return path ? virtual + path : null
    },
    load(id) {
      if (!id.startsWith(virtual)) return null
      return Object.entries(modules[id.slice(virtual.length)])
        .map(([name, key]) => `export const ${name} = globalThis.${host}.${key}`)
        .join('\n')
    },
  }
}

/**
 * A script the worker injects into a Twitch tab's isolated world that renders
 * in the overlay's React tree (content/settings-window.js, content/recap.js).
 * It is built on its own so it never counts against content/twitch.js, and it
 * takes React and every stateful module from the content script through
 * `contract` (see hostedChunkPlugin).
 */
export function hostedChunkConfig({ entry, fileName, name, contract, plugins = [] }: {
  entry: string
  fileName: string
  name: string
  contract: HostedChunkContract
  /** Run before the shared ones, such as a transform of what this chunk reads. */
  plugins?: Plugin[]
}): UserConfig {
  // The host object carries React itself, so this build must not resolve it to a file.
  const { react: _react, 'react-dom': _reactDom, ...packageAliases } = extensionResolve().alias
  return {
    root,
    plugins: [...plugins, hostedChunkPlugin(contract), react()],
    resolve: { alias: packageAliases },
    // The same build constants as content/twitch.js (vite.content.config.ts).
    define: {
      __EXTENSION_STORE_BUILD__: JSON.stringify(isStoreBuild),
      __EXTENSION_TARGET__: JSON.stringify(extensionTarget),
      __EXTENSION_BUILD_ID__: JSON.stringify(extensionBuildId),
      __EXTENSION_RELEASE_PREVIEW__: JSON.stringify(extensionReleasePreview),
      __TWITCH_SIGNIN_STAGE__: JSON.stringify(resolveTwitchSignInStage(extensionTarget)),
      __TWITCH_FOLLOWS_BUILD__: JSON.stringify(hasTwitchFollows()),
    },
    build: {
      minify: 'terser',
      terserOptions: {
        safari10: false,
        compress: { passes: 2, toplevel: true },
        mangle: { toplevel: true },
      },
      outDir: 'dist',
      emptyOutDir: false,
      copyPublicDir: false,
      rollupOptions: {
        input: resolve(root, entry),
        output: {
          ...sharedOutput,
          entryFileNames: fileName,
          format: 'iife',
          // Does nothing in a tab that reloaded after the ask: the content script there hasn't set the host yet, and it asks again.
          banner: `globalThis.${contract.host}&&`,
          inlineDynamicImports: true,
          name,
          globals: Object.fromEntries(
            Object.entries(contract.packages).map(([pkg, key]) => [pkg, `${contract.host}.${key}`]),
          ),
        },
      },
    },
  }
}
