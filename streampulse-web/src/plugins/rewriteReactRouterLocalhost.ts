import type { Plugin } from 'vite'

/**
 * React Router embeds `http://localhost` as a relative-URL parse base.
 * Rewrite it in production builds to a non-local reserved origin so portal
 * assets never ship a bare localhost literal that could mask real leaks.
 *
 * Its package exports always name the development build. The production one differs only in this
 * constant, so turning it off drops the developer warnings from every page's shared script.
 */
export const REACT_ROUTER_URL_BASE = 'https://invalid.invalid'

export function rewriteReactRouterLocalhostPlugin(): Plugin {
  return {
    name: 'rewrite-react-router-localhost',
    apply: 'build',
    enforce: 'pre',
    transform(code, id) {
      const normalized = id.replace(/\\/g, '/')
      if (!/node_modules\/(?:react-router(?:-dom)?)\//.test(normalized)) return null
      const next = code
        .replace(/http:\/\/localhost/g, REACT_ROUTER_URL_BASE)
        .replace('var ENABLE_DEV_WARNINGS = true;', 'var ENABLE_DEV_WARNINGS = false;')
      return next === code ? null : { code: next, map: null }
    },
  }
}
