import { GuideRows, HelpShell } from './HelpShell'
import { GUIDE_GROUPS, GUIDES } from './guideList'

/** /guides: every guide as a row. */
export default function GuidesIndex() {
  return (
    <HelpShell testId="guides-index">
      <h1>Twitch guides</h1>
      <p className="doc__lede">Short answers for watching, saving and sharing Twitch streams.</p>
      {GUIDE_GROUPS.map((group) => <section key={group}><h2>{group}</h2><GuideRows guides={GUIDES.filter((entry) => entry.group === group)} /></section>)}
    </HelpShell>
  )
}
