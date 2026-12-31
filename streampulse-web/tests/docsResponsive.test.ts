import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
it('lets a long API address wrap and account identity at narrow widths', () => {
 const css = readFileSync('src/routes/public/guides/help-shell.css', 'utf8')
 expect(css).toMatch(/\.docs \.doc__main :is\(code, kbd\) \{[^}]*overflow-wrap: anywhere/)
})
