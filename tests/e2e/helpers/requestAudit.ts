import type { BrowserContext, Request, Worker } from '@playwright/test'

/**
 * Reads every HTTP request a browser context makes and says what is wrong with
 * the ones nobody allowed. Values stay in memory: only `shapeOf` is for a report,
 * and it holds names and kinds, never what a header, query or body said.
 */
export type SeenRequest = {
  method: string
  origin: string
  path: string
  /** Every pair in the address, in order: a name can come twice, and each value was sent. */
  query: readonly (readonly [name: string, value: string])[]
  headers: Record<string, string>
  body: string | null
}

export type RequestRule = {
  method: 'GET' | 'POST' | 'OPTIONS'
  origin: string
  path: RegExp
  /** Every query field this route may carry, and what its value may look like. */
  query?: Record<string, RegExp>
  /** Top-level fields of a JSON body. Left out: the request has no body. */
  body?: readonly string[]
  /** Named headers this route may carry on top of the browser's own. */
  headers?: readonly string[]
}

/** Headers that can say who is asking. Anything here on a public read is a failure. */
const CREDENTIAL_HEADER = /^(authorization|proxy-authorization|cookie)$|token|secret|session|credential|api-?key|device-?id|account/i
/** Fetch metadata and content negotiation, which the browser writes on every request. */
const PLAIN_HEADER = /^(sec-ch-ua(-.*)?|sec-fetch-(site|mode|dest|user|storage-access)|accept(-encoding|-language)?|user-agent|referer|origin|upgrade-insecure-requests|cache-control|pragma|priority|connection|host|content-type|content-length|access-control-request-(method|headers))$/i

export async function readRequest(request: Request): Promise<SeenRequest> {
  const url = new URL(request.url())
  // `headers()` leaves cookies out by design; `allHeaders()` is the full list.
  const headers = await request.allHeaders()
  return { method: request.method(), origin: url.origin, path: url.pathname, query: [...url.searchParams], headers, body: request.postData() }
}

/** Starts reading; `settled()` waits until every request seen so far is on the list. */
export function auditRequests(context: BrowserContext) {
  const seen: SeenRequest[] = []
  let reading: Promise<void>[] = []
  const listen = (request: Request) => {
    if (!/^https?:/.test(request.url())) return
    reading.push(readRequest(request).then(entry => { seen.push(entry) }))
  }
  context.on('request', listen)
  return {
    seen,
    async settled() {
      while (reading.length) { const waiting = reading; reading = []; await Promise.all(waiting) }
      return seen
    },
    stop() { context.off('request', listen) },
  }
}

const bodyFields = (body: string | null): string[] | null => {
  if (body === null || body === '') return null
  try {
    const value = JSON.parse(body) as unknown
    return value && typeof value === 'object' && !Array.isArray(value) ? Object.keys(value).sort() : ['(not an object)']
  } catch { return ['(not JSON)'] }
}

/** What is wrong with one request under these rules; empty when it is allowed. */
export function problemsOf(request: SeenRequest, rules: readonly RequestRule[]): string[] {
  const problems: string[] = []
  const rule = rules.find(entry => entry.method === request.method && entry.origin === request.origin && entry.path.test(request.path))
  for (const name of Object.keys(request.headers)) {
    if (rule?.headers?.includes(name.toLowerCase())) continue
    if (CREDENTIAL_HEADER.test(name)) problems.push(`credential header ${name.toLowerCase()}`)
    else if (!PLAIN_HEADER.test(name)) problems.push(`unexpected header ${name.toLowerCase()}`)
  }
  if (!rule) return [...problems, 'destination not allowed']
  for (const name of new Set(request.query.map(([field]) => field))) {
    const allowed = rule.query?.[name]
    const values = request.query.flatMap(([field, value]) => field === name ? [value] : [])
    if (!allowed) problems.push(`query field ${name}`)
    else if (!values.every(value => allowed.test(value))) problems.push(`query value of ${name}`)
    if (values.length > 1) problems.push(`query field ${name} repeated`)
  }
  const fields = bodyFields(request.body)
  if (fields && !rule.body) problems.push('unexpected body')
  else if (fields) for (const field of fields) if (!rule.body!.includes(field)) problems.push(`body field ${field}`)
  return problems
}

export const shapeOf = (request: SeenRequest) => ({
  method: request.method, origin: request.origin, path: request.path,
  query: request.query.map(([name]) => name).sort(), body: bodyFields(request.body), headers: Object.keys(request.headers).map(name => name.toLowerCase()).sort(),
})

export const audit = (requests: readonly SeenRequest[], rules: readonly RequestRule[]) =>
  requests.flatMap(request => {
    const problems = problemsOf(request, rules)
    return problems.length ? [{ request: `${request.method} ${request.origin}${request.path}`, problems }] : []
  })

/** Records the credentials mode of each fetch the worker makes from now on. */
export async function watchCredentialModes(worker: Worker) {
  await worker.evaluate(() => {
    const scope = globalThis as typeof globalThis & { __modes?: string[] }
    if (scope.__modes) return
    const modes: string[] = scope.__modes = []
    const real = globalThis.fetch.bind(globalThis)
    globalThis.fetch = (input, init) => {
      const mode = init?.credentials ?? (input instanceof Request ? input.credentials : 'same-origin')
      const url = input instanceof Request ? input.url : String(input)
      if (/^https?:/.test(url)) modes.push(`${mode} ${new URL(url).origin}`)
      return real(input, init)
    }
  })
  return () => worker.evaluate(() => [...((globalThis as typeof globalThis & { __modes?: string[] }).__modes ?? [])])
}
