import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, Lock } from 'lucide-react'
import type { DocRailItem } from '../../ui/components/DocRail'
import { InstallCta } from '../../ui/components/InstallCta'
import { discordInviteUrl } from '../../lib/discord'
import { SECURITY_REPORT_URL } from '../../lib/externalLinks'
import { feedbackSiteKey, supportFormAvailability } from '../../lib/supportForm'
import { FeedbackFormSlot, PublicAlternatives, type FeedbackPhase } from './FeedbackForm'
import { GuideRows, HelpShell } from './guides/HelpShell'
import { GUIDES } from './guides/guideList'
import './support.css'

const OPEN_SUB = 'Report a problem or share an idea. No account needed.'
const CLOSED_SUB = "The private form isn't taking messages right now."
/** A build without a site key has no form, so the card only lists where to ask. */
const NO_FORM_SUB = 'Post in public, or email the team.'

const RAIL: ReadonlyArray<DocRailItem> = [
  { id: 'install', label: 'Install' },
  {
    id: 'fix',
    label: 'Fix problems',
    items: [
      { id: 'switch', label: 'Switch is missing' },
      { id: 'coverage', label: 'Numbers look low' },
      { id: 'twitch-access', label: 'Access to Twitch' },
      { id: 'billing-email', label: 'Billing email' },
    ],
  },
  { id: 'hub', label: 'Use the Hub' },
  { id: 'numbers', label: 'What the numbers mean' },
  { id: 'guides', label: 'Guides' },
  { id: 'ask', label: 'Ask us' },
  { id: 'api', label: 'API' },
]

/** One problem as a row that opens and closes; its heading carries the old section id, so a link to it opens the card. */
function Issue({ id, title, open = false, children }: { id: string; title: string; open?: boolean; children: ReactNode }) {
  return (
    <details className="help-issue" open={open} data-issue={id}>
      <summary>
        <h3 id={id}>{title}</h3>
        <ChevronDown aria-hidden="true" />
      </summary>
      <div className="help-issue__body">{children}</div>
    </details>
  )
}

/**
 * /help: install, fix problems, ask us. The old help pages open a section of
 * it (src/routes/index.tsx): /docs and /install open Install, /support opens
 * Fix problems, /feedback opens the form. Their old anchors keep a section of
 * the same id here, or are mapped to one there.
 *
 * Discord and GitHub show under Ask us only while the private form can take a
 * message. Otherwise the form's card lists them itself, so they never show
 * twice. In the prerender of a configured build they hide without JavaScript,
 * where the card falls back to that list too.
 *
 * Layout: the plain docs shell the guides use (guides/HelpShell; Aron, 29 Dec):
 * greys only, the problems as rows with the first one open.
 */
export default function Help() {
  const formReady = supportFormAvailability(feedbackSiteKey()) === 'ready'
  const [phase, setPhase] = useState<FeedbackPhase>(() => (formReady ? 'open' : 'unavailable'))
  const prerender = typeof window === 'undefined'
  // Discord is named only where its button is drawn (PublicAlternatives).
  const discord = discordInviteUrl() !== null
  const publicPlaces = discord ? 'Discord or GitHub' : 'GitHub'
  return (
    <HelpShell testId="help-page" sections={RAIL}>
        <header>
          <h1>Help</h1>
          <p className="doc__lede">Install StreamPulse, fix a problem, or ask us.</p>
          <p className="help-page__status" data-testid="help-status">
            <Link to="/status">Service status</Link>
          </p>
        </header>

        <section id="install" aria-labelledby="install-title">
          <h2 id="install-title">Install</h2>
          <p>
            StreamPulse is a free extension for Chrome, Brave, Edge and Firefox on a computer, not a phone.
            Install it, open a Twitch channel or VOD, and use the <strong>Chat / Pulse</strong> switch at the top of chat.
          </p>
          <div className="help-stores">
            <InstallCta store="chrome" label="short" className="help-store help-store--main" data-cta="chrome-install-help" />
            <InstallCta store="edge" label="short" className="help-store" data-cta="edge-install-help" />
            <InstallCta store="firefox" label="short" className="help-store" data-cta="firefox-install-help" />
          </div>
          <p>
            <strong>Only install from the stores:</strong> the Chrome Web Store, Edge Add-ons or Firefox Add-ons.
            Never install StreamPulse from a download site.
          </p>
        </section>

        <section id="fix" aria-labelledby="fix-title">
          <h2 id="fix-title">Fix problems</h2>
          <Issue id="switch" title="The Chat / Pulse switch is missing" open>
            <ol>
              <li>
                Check that StreamPulse is on in your browser's extensions page: Chrome or Brave{' '}
                <code>chrome://extensions</code>, Edge <code>edge://extensions</code>, Firefox <code>about:addons</code>.
              </li>
              <li>Turn StreamPulse off and on again.</li>
              <li>Reload the Twitch tab (<kbd>Ctrl+F5</kbd> or <kbd>Cmd+Shift+R</kbd>).</li>
              <li>Open Twitch chat and look for the <strong>Chat / Pulse</strong> switch at the top. Channels with nothing to chart stay on Chat.</li>
            </ol>
          </Issue>

          <Issue id="coverage" title="Numbers look low or missing">
            <p>
              StreamPulse only shows what it collected. Coverage is about the time window you picked, not the whole
              broadcast, and a gap is not zero activity.
            </p>
            <p>
              On the Hub, chat numbers count messages in the channels we track, not all of Twitch. A gap in the chart
              means we have no count for that time. Chat may have been busy.
            </p>
          </Issue>

          <Issue id="twitch-access" title="Why does it need access to Twitch?">
            <p>
              StreamPulse draws its panel on Twitch pages. It reads which channel, stream or video you have open and
              sends that ID to StreamPulse to load the chart. This can show us which Twitch page you opened.
            </p>
            <p>
              It also reads the chat lines on your screen, for chat speed and chat effects. That happens in your
              browser, and the lines are not sent to us.
            </p>
            <p>
              My Moments asks us for chat numbers around the moments it lists, even when you're signed out or sync is
              off. To stop sending new watches, turn off history sync on the extension's settings page, under My
              Moments history (Privacy &amp; data in version 0.3.3 and earlier). A batch of up to 50 watches already on its
              way can still arrive. Your other browsers stop the next time they check.
            </p>
            <p>
              The Chrome Web Store version asks for two sites: Twitch and the StreamPulse API. The{' '}
              <Link to="/privacy#by-feature">privacy policy</Link> says what each feature uses and how to delete it.
            </p>
          </Issue>

          <Issue id="billing-email" title="Can't get into your billing email?">
            <p>Still signed in on the browser you paid in? Open Supporter → Manage subscription and change the email for receipts and billing notices.</p>
            <p>
              If not, we can't move the membership. Email{' '}
              <a href="mailto:privacy@streampulse.stream">privacy@streampulse.stream</a>{' '}
              with the old billing email, your card's last 4 digits and the date of one charge. We'll review your request to stop future renewals. You can join again with an email you can use. If the old subscription is still active, you could be charged for both.
            </p>
            <p>Never send your full card number, security code or ID.</p>
            <p>We answer within 7 days. Your bank may also be able to block future charges from STREAMPULSE.</p>
          </Issue>
        </section>

        <section id="hub" aria-labelledby="hub-title">
          <h2 id="hub-title">Use the Hub</h2>
          <p>
            The <Link to="/analytics">Hub</Link> shows chat stats, top emotes and reaction moments for the channels
            we track. It never shows raw chat or who said what.
          </p>
          <ol>
            <li>Search a channel, or pick one under Busiest now.</li>
            <li>Open a moment to see its stream time. The video may be pending or gone even when the stats are there.</li>
          </ol>
        </section>

        <section id="numbers" aria-labelledby="numbers-title">
          <h2 id="numbers-title">What the numbers mean</h2>
          <ul>
            <li><strong>vs usual:</strong> chat in the last 5 minutes next to that stream's own average so far. 2× is twice its usual.</li>
            <li><strong>6× on a moment:</strong> chat or emotes ran at six times what that stream was doing just before.</li>
            <li><strong>≥ or “at least”:</strong> we counted this many, and the real number may be higher.</li>
            <li><strong>Partly counted:</strong> some messages may be missing, so the number may be low.</li>
            <li><strong>Viewers (sample):</strong> viewers added up across the live channels we checked, not all of Twitch.</li>
            <li><strong>Not updated since:</strong> the numbers stopped at that time. Chat may be different now.</li>
            <li><strong>A dash (—):</strong> not measured. It doesn't mean zero.</li>
          </ul>
        </section>

        <section id="guides" aria-labelledby="guides-title">
          <h2 id="guides-title">Guides</h2>
          <GuideRows guides={GUIDES} />
        </section>

        <section id="ask" aria-labelledby="ask-title">
          <h2 id="ask-title">Ask us</h2>
          <p data-testid="help-ask-intro">
            {phase === 'unavailable'
              ? `Ask in public on ${publicPlaces}. ${discord ? 'The links are' : 'The link is'} below.`
              : `Ask in public on ${publicPlaces}, or send the team a private message with the form below.`}
          </p>
          {phase === 'open' ? (
            <div className={prerender ? 'feedback-js-only' : undefined} data-testid="help-ask-public">
              <PublicAlternatives />
            </div>
          ) : null}
          <div className="help-contact">
            <section id="contact" aria-labelledby="contact-title">
              <h3 id="contact-title">Contact by email<span className="help-tag"><span className="sr-only">, </span>private</span></h3>
              <p>
                Email <a href="mailto:privacy@streampulse.stream">privacy@streampulse.stream</a> for privacy, legal,
                billing and refund questions. Aron answers billing, cancellation and refund requests within 7 days.
              </p>
            </section>
            <section id="security" aria-labelledby="security-title">
              <h3 id="security-title">Security reports<span className="help-tag"><span className="sr-only">, </span>private</span></h3>
              <p data-testid="help-security-report">
                Report a vulnerability privately through{' '}
                <a href={SECURITY_REPORT_URL} target="_blank" rel="noopener noreferrer"
                  aria-label="GitHub private vulnerability reporting (opens in a new tab)">GitHub private vulnerability reporting</a>.
                Only the maintainers see it, and it needs a GitHub account. Don't post vulnerability details in public issues{discord ? ', on Discord' : ''}{formReady ? ' or in the form' : ''}.
              </p>
            </section>
          </div>
          <h3>What to include</h3>
          <ul>
            <li>Your browser and its version, and the StreamPulse version.</li>
            <li>The Twitch channel or VOD.</li>
            <li>The exact error, and whether the Chat / Pulse switch shows.</li>
          </ul>
          <p className="docs-note">
            <strong>Don’t send:</strong> Twitch cookies, authorization headers, raw chat exports, passwords, access keys, or screenshots that show any of them.
          </p>
        </section>

        <section id="feedback" className="feedback-card" aria-labelledby="feedback-title" data-testid="help-feedback">
          <h2 id="feedback-title" className="feedback-card__title">{formReady ? 'Send private feedback' : 'Ask a question'}</h2>
          {phase !== 'unavailable' ? (
            <>
              <p className={prerender ? 'feedback-card__sub feedback-js-only' : 'feedback-card__sub'} data-testid="help-feedback-sub">{OPEN_SUB}</p>
              {prerender ? <noscript><p className="feedback-card__sub">{CLOSED_SUB}</p></noscript> : null}
            </>
          ) : <p className="feedback-card__sub" data-testid="help-feedback-sub">{formReady ? CLOSED_SUB : NO_FORM_SUB}</p>}
          <FeedbackFormSlot
            onPhase={setPhase}
            lead={(
              <p className="feedback-card__private" data-testid="feedback-private-note">
                <Lock aria-hidden="true" />
                <span>Private. Only the StreamPulse team reads it; nothing here is posted publicly.</span>
              </p>
            )}
          />
        </section>

        <section id="api" aria-labelledby="api-title">
          <h2 id="api-title">API</h2>
          <p>You can read the same chat counts from your own script. It’s free and needs no key: see the <Link to="/docs/api">API reference</Link>.</p>
        </section>
    </HelpShell>
  )
}
