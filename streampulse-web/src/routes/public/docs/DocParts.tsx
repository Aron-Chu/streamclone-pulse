import { useEffect, useRef, useState, type ReactNode } from 'react'

/** Every documented address starts here. */
export const API_ORIGIN = 'https://api.streampulse.stream'

/** Says "Copied" only once the text is on the clipboard. */
function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => () => clearTimeout(timer.current), [])
  async function copy() {
    try { await navigator.clipboard.writeText(text) } catch { return }
    setCopied(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setCopied(false), 1600)
  }
  return (
    <button type="button" className="ref-copy" aria-label={copied ? 'Copied' : label} onClick={() => { void copy() }}>
      {copied ? 'Copied' : 'Copy'}
    </button>
  )
}

/** One address, with a button that copies it in full. */
export function Endpoint({ path }: { path: string }) {
  return (
    <div className="ref-url">
      <b>GET</b>
      <code>{path}</code>
      <CopyButton text={`${API_ORIGIN}${path}`} label={`Copy the address of ${path}`} />
    </div>
  )
}

export type NameRow = readonly [name: string, type: string, what: ReactNode]

/** A table of names: what you can ask for, what comes back, or what an error means. */
export function Names({ caption, head, cols = ['Type', 'What it is'], rows }: {
  caption: string
  head: string
  cols?: readonly [string, string]
  rows: readonly NameRow[]
}) {
  return (
    <table className="ref-table">
      <caption className="sr-only">{caption}</caption>
      <thead><tr><th scope="col">{head}</th><th scope="col">{cols[0]}</th><th scope="col">{cols[1]}</th></tr></thead>
      <tbody>
        {rows.map(([name, type, what]) => <tr key={name}><th scope="row"><code>{name}</code></th><td>{type}</td><td>{what}</td></tr>)}
      </tbody>
    </table>
  )
}

/** Code to copy, in one language or a few. */
export function Code({ title, samples }: { title: string; samples: readonly (readonly [language: string, code: string])[] }) {
  const [at, setAt] = useState(0)
  const code = samples[at]![1]
  return (
    <figure className="ref-code">
      <figcaption>
        {samples.length > 1
          ? <span role="group" aria-label={`${title}: language`}>{samples.map(([language], index) => <button key={language} type="button" aria-pressed={index === at} onClick={() => setAt(index)}>{language}</button>)}</span>
          : <span>{title}</span>}
        <CopyButton text={code} label={`Copy: ${title}`} />
      </figcaption>
      <pre tabIndex={0} role="region" aria-label={title}><code>{code}</code></pre>
    </figure>
  )
}
