import { Link } from 'react-router-dom'
import { HelpShell } from '../guides/HelpShell'
import { Endpoint } from './DocParts'
import './docs-ref.css'

/** /docs: where a developer starts. Old /docs#… links go on to Help (src/routes/index.tsx). */
export default function DocsHome() {
  return (
    <HelpShell testId="docs-home">
      <h1>StreamPulse for developers</h1>
      <p className="doc__lede">Read live Twitch chat counts from your own script. No key and no sign-up.</p>
      <Endpoint path="/v1/public/hub?activityWindow=30m" />

      <h2>Start here</h2>
      <ul className="docs-rows">
        <li><Link to="/docs/api">API reference</Link><span>Each address, what you can ask for and what comes back.</span></li>
        <li><Link to="/docs/api#limits">Limits and fair use</Link><span>How often to ask, and what you can do with the numbers.</span></li>
        <li><Link to="/docs/connector">AI connector</Link><span>Ask about chat from an AI app. Not open yet.</span></li>
      </ul>

      <h2>Good to know</h2>
      <ul className="docs-rows">
        <li><Link to="/help#coverage">How we count</Link><span>Which channels we track, and why some minutes are missing.</span></li>
        <li><Link to="/status">Status</Link><span>Check here first if the numbers stop moving.</span></li>
        <li><Link to="/changelog">Changelog</Link><span>What changed and when.</span></li>
        <li><Link to="/help">Help with the extension</Link><span>Installing it, and fixing common problems.</span></li>
      </ul>
    </HelpShell>
  )
}
