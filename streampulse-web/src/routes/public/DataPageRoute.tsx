import { registerPageMetadata } from '../../lib/pageMetadata'
import DataPage, { type DataPagePayload } from './DataPage'
import NotFound from './NotFound'

const payloads = import.meta.glob<DataPagePayload & { title: string; description: string }>('../../generated/data-pages/*.json', { import: 'default' })

/** The page at one address with its numbers already in, or the ordinary 404 for an address we have no numbers for. */
export async function loadDataPage(path: string) {
  const load = payloads[`../../generated/data-pages/${path.slice(1).replace(/\//g, '--')}.json`]
  if (!load) return { default: NotFound }
  const page = await load()
  registerPageMetadata({ title: page.title, description: page.description, canonicalPath: page.path, robots: page.localOnly ? 'noindex,nofollow' : 'index,follow' })
  return { default: () => <DataPage page={page} /> }
}
