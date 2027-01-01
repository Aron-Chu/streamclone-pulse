import { Link } from 'react-router-dom'
import { HelpShell } from '../guides/HelpShell'
import { Names } from './DocParts'
import './docs-ref.css'

const SECTIONS = [
  { id: 'ask', label: 'What you can ask' },
  { id: 'tools', label: 'What it can look up' },
  { id: 'not', label: 'What it can’t tell you' },
]

/** /docs/connector: asking from an AI app. It isn't open yet, so the page says so first and stays out of search. */
export default function Connector() {
  return (
    <HelpShell testId="docs-connector" sections={SECTIONS}>
      <h1>AI connector</h1>
      <p className="doc__lede">Ask an AI app about a stream’s chat and get the minute, with a link to it.</p>
      <p className="docs-note">Not open yet. Until then, use the <Link to="/docs/api">API</Link>.</p>

      <section aria-labelledby="ask">
        <h2 id="ask">What you can ask</h2>
        <ul>
          <li>When was chat busiest in Harborlight’s last stream?</li>
          <li>Which emotes led in that minute?</li>
          <li>Which finished streams do you have for PixelFerry?</li>
        </ul>
      </section>

      <section aria-labelledby="tools">
        <h2 id="tools">What it can look up</h2>
        <Names caption="What it can look up" head="Tool" cols={['Gives', 'What it is']} rows={[
          ['recent_streams', 'a list', 'A channel’s finished streams, newest first.'],
          ['big_moments', 'a list', 'The busiest minutes of one stream, the emotes that led, and a link to each.'],
        ]} />
      </section>

      <section aria-labelledby="not">
        <h2 id="not">What it can’t tell you</h2>
        <p>It has counts, not chat messages. It can’t say what someone wrote, who wrote it or why chat reacted.</p>
      </section>
    </HelpShell>
  )
}
