import { Link } from 'react-router-dom'
import { PublicLayout } from '../../ui/components/PublicLayout'
import { DocPage, DocRail, type DocRailItem } from '../../ui/components/DocRail'
import { LegalSections } from '../../ui/components/LegalSections'
import { REFUNDS_PATH, SUPPORTER_PATH, TERMS_PATH } from '../../lib/externalLinks'
import { PrelaunchNotice } from './PrelaunchNotice'
import { supporterChatBadgesEnabled } from '../../lib/supporterChatBadgesFlag'
import { supporterWithdrawalEnabled } from '../../lib/supporterWithdrawal'
import { accountMomentsEnabled } from '../../lib/accountMoments'
import { nativeClipsEnabled } from '../../lib/nativeClipsFlag'
import {
  PRIVACY_CHATTER_IDENTITY_EXCEPTION,
  PRIVACY_SEEN_IN_CHAT_HEADING,
  PRIVACY_TWITCH_PLAIN_ID_SENTENCE,
  PRIVACY_TWITCH_THIRD_PARTY_SEEN_IN_CHAT,
  PrivacyObservesChatUsernames,
  PrivacySeenInChatBody,
} from '../../ui/components/SupporterChatBadgeCopy'
import './legal.css'

/** The rail: every section, Seen in chat only while its copy shows (launch day). */
function rail(): ReadonlyArray<DocRailItem> {
  return [
    { id: 'privacy-glance', label: 'At a glance' },
    { id: 'by-feature', label: 'Feature by feature' },
    { id: 'account', label: 'Your account' },
    ...(supporterChatBadgesEnabled() ? [{ id: 'seen-in-chat', label: 'Seen in chat' }] : []),
    { id: 'payments', label: 'Payment data' },
    { id: 'cookies', label: 'Cookies' },
    { id: 'website-analytics', label: 'Website analytics' },
    { id: 'feedback-form', label: 'Feedback form' },
    { id: 'extension-feedback', label: 'Extension feedback' },
    { id: 'extension-observes', label: 'What the extension sees' },
    { id: 'sent', label: 'What is sent' },
    { id: 'stored', label: 'What is stored' },
    { id: 'services', label: 'Other services' },
    { id: 'purpose', label: 'Purpose' },
    { id: 'retention', label: 'Retention and deletion' },
    { id: 'chrome-web-store', label: 'Chrome Web Store use' },
    { id: 'pilot', label: 'Pilot features' },
    { id: 'contact', label: 'Contact' },
    { id: 'related', label: 'Related documents' },
    { id: 'changes', label: 'Changes' },
  ]
}

/**
 * Public privacy policy for StreamPulse (portal + browser extension). Current behavior only.
 *
 * Layout: board site-pages-30nov, Legal reader ★A (30 Nov): a rail of every
 * section beside one column, all sections open, a # link on each heading.
 */
export default function Privacy() {
  return (
    <PublicLayout>
      <DocPage testId="privacy-policy" rail={<DocRail title="Sections" items={rail()} />}>
        <header>
          <h1>Privacy Policy</h1>
          <p className="doc__meta">
            Last updated: January 1, 2027 · Applies to <code>streampulse.stream</code> and the StreamPulse browser extension (Chrome, Brave, Edge and Firefox).
          </p>
        </header>

        {/* What stays, what leaves, how sync stops and the limits first, then six plain
            lines, then the full policy (audit row 1, Aron 11-02). The sections below are
            the policy; this box only points at them. The limits are the code's own:
            tests/privacyLimits.test.ts in the extension runs them. */}
        <section aria-labelledby="privacy-glance">
          <h2 id="privacy-glance" className="sr-only">At a glance</h2>
          <dl className="legal-lead" data-testid="privacy-lead">
            <div>
              <dt>Stays in your browser</dt>
              <dd>
                Your notes, saved pictures and the chat lines on your screen. Bookmarks and watched moments too,
                unless you link an account.
              </dd>
            </div>
            <div>
              <dt>Goes to StreamPulse</dt>
              <dd>
                The channel, stream or video you open on Twitch, to load its chart. Opening My Moments also sends a
                stream ID and a time window for the moments it lists, even with sync off. Those lookups don&rsquo;t
                use your sign-in.
              </dd>
            </div>
            <div>
              <dt>Sync, and how to stop it</dt>
              <dd>
                New bookmarks go to an account you link. History sync is a separate switch and starts off. Turn it
                off on the extension&rsquo;s settings page, under My Moments history (Privacy &amp; data in
                version 0.3.3 and earlier). Once StreamPulse confirms, the account&rsquo;s copy is deleted. A batch of
                up to 50 watches already on its way can still arrive. Your other browsers stop the next time they
                check.
              </dd>
            </div>
            <div>
              <dt>Limits</dt>
              <dd>
                History shows up to 1,000 recent watches from the last 7, 30 or 90 days, whichever you choose. The
                oldest can drop off sooner. Your streamers keeps up to 50 channels. Adding another replaces the oldest.
              </dd>
            </div>
          </dl>
          <PrelaunchNotice />
          <ul className="legal-glance">
            <li>
              StreamPulse shows minute-by-minute totals of Twitch chat and emotes. The extension and
              this site do not expose raw chat messages or chatter identity to users{supporterChatBadgesEnabled() ? PRIVACY_CHATTER_IDENTITY_EXCEPTION : ''}.
            </li>
            <li>
              No account is needed: the free tools work without one. Connecting the extension works
              without a Twitch identity or email address, and starts no payment.
            </li>
            <li>
              StreamPulse uses no advertising or tracking cookies. Optional website analytics stay off
              unless you turn them on.
            </li>
            <li>Supporter payments, once sign-ups open: card details go to Stripe, never to StreamPulse.</li>
            <li>If you show your Twitch follows, the list is read in your browser and never reaches StreamPulse&rsquo;s servers.</li>
            <li className="legal-glance__plain">
              Questions: <a href="mailto:privacy@streampulse.stream">privacy@<wbr />streampulse.stream</a>
            </li>
          </ul>
        </section>

        {/* Every h2 below gets a # link to itself (LegalSections). */}
        <LegalSections>
        <h2 id="by-feature">Feature by feature</h2>
        <p>
          The short version for each feature. The sections after this one have the full detail.
        </p>
        <section data-testid="privacy-feature-panel">
          <h3>The Pulse panel and charts</h3>
          <ul>
            <li><strong>Reads on Twitch:</strong> the page you have open, and its channel, stream and video IDs.</li>
            <li>
              <strong>Sends to StreamPulse:</strong> those IDs, so the chart can load. They can show which Twitch
              page you opened.
            </li>
            <li>
              <strong>Stays in your browser:</strong> your settings and short-lived copies of charts. Your browser
              may sync the settings between your own devices.
            </li>
            <li>
              <strong>Kept for:</strong> chart copies go when the browser session ends. Settings stay until you change
              them or uninstall the extension.
            </li>
          </ul>
        </section>
        <section data-testid="privacy-feature-chat">
          <h3>Chat speed and chat effects</h3>
          <ul>
            <li><strong>Reads on Twitch:</strong> the chat lines and emotes on your screen.</li>
            <li><strong>Sends to StreamPulse:</strong> nothing from those lines. The counting happens in your browser.</li>
            <li><strong>Kept for:</strong> chat lines are not saved. You can switch chat effects off in Settings.</li>
          </ul>
        </section>
        <section data-testid="privacy-feature-moments">
          <h3>My Moments</h3>
          <ul>
            <li>
              <strong>Reads on Twitch:</strong> the channel, stream or video and the time of a moment you save. With
              history on, also the moments you jump to and watch, and which minutes of a VOD you watched. With Moment
              pictures on, a still from the player.
            </li>
            <li>
              <strong>Stays in your browser:</strong> notes, pictures and the minutes you watched, always. Without a linked account, your
              bookmarks and history too.
            </li>
            <li>
              <strong>Sends to StreamPulse:</strong> opening My Moments asks for the public chat numbers around the
              moments it lists, saved or in History. Each request carries a stream ID and the start of a time window,
              a whole minute about eleven minutes before the moment, or the start of the stream. Moments at the same
              time in a stream share one request, and a moment without a stream ID sends none. These requests go out
              signed out or with sync off, and carry no sign-in or cookie.
            </li>
            <li>
              <strong>Optional sync:</strong> with a linked account, new bookmarks are saved to it. History sync is a
              separate switch and starts off. Turning it on sends the watches kept here for that account, including
              earlier ones, then new ones. Your other browsers signed in to that account then start keeping and
              sending their watches too. You can turn History off in each one.
            </li>
            <li>
              <strong>Turning sync off:</strong> the switch is on the extension&rsquo;s settings page, under My
              Moments history (Privacy &amp; data in version 0.3.3 and earlier). Once StreamPulse confirms, the
              account&rsquo;s copy is deleted. Until then the account may still hold it, and the page tells you.
            </li>
            <li>
              <strong>If StreamPulse can&rsquo;t be reached:</strong> version 0.3.3 and earlier change nothing, so try
              again. Newer versions stop sending from this browser at once, and ask again on their own while you stay
              signed in, for example when the browser starts or when you open My Moments. If you sign out first, they
              ask again after you sign back in to the same account here.
            </li>
            <li>
              <strong>Other browsers:</strong> each one signed in to that account finds out the next time it checks with
              StreamPulse, and can send a batch of up to 50 watches before it does. A request already sent can&rsquo;t
              be called back. StreamPulse refuses a batch that arrives after sync is off, and deletes one that arrived
              before.
            </li>
            <li>
              <strong>Kept for:</strong> bookmarks stay until you remove them. History starts off. Once on, it shows
              up to 1,000 recent watches from the last 7, 30 or 90 days, whichever you pick. The oldest can drop off
              sooner. My Moments stops showing an expired watch within about a minute on a page you leave open. It is
              removed from this browser when My Moments next updates its list.
            </li>
            <li>
              <strong>To delete it:</strong> remove a bookmark, clear history, or remove saved pictures in Settings.
              Clearing synced history also clears the account's copy, and your other browsers drop theirs the next
              time they sync. Turning sync off deletes the account's copy once StreamPulse confirms, and leaves the one
              in this browser. Turning history off stops new watches being kept and deletes nothing. Signing out does
              not delete the account's copy.
            </li>
          </ul>
        </section>
        <section data-testid="privacy-feature-streamers">
          <h3>Your streamers</h3>
          <ul>
            <li><strong>Reads on Twitch:</strong> nothing extra. You choose the channels.</li>
            <li>
              <strong>Sends to StreamPulse:</strong> one channel per request while the widget is on screen, never the
              whole list at once.
            </li>
            <li>
              <strong>Kept for:</strong> the list stays in your browser's synced settings until you remove a channel
              or uninstall the extension. It keeps up to 50 channels: adding another replaces the oldest.
            </li>
          </ul>
        </section>
        <section data-testid="privacy-feature-account">
          <h3>A linked account, if you have one</h3>
          <ul>
            <li>
              <strong>Stays in your browser:</strong> a private credential in extension-only storage. Twitch pages
              can't read it.
            </li>
            <li>
              <strong>Sends to StreamPulse:</strong> that credential, to check your account, membership status and
              renewal date.
            </li>
            <li>
              <strong>To delete it:</strong> signing out ends that device's access. To ask for the account itself to be
              deleted, see <a href="#retention">Retention and deletion</a>.
            </li>
          </ul>
        </section>
        <section data-testid="privacy-feature-website">
          <h3>This website</h3>
          <ul>
            <li><strong>Times:</strong> your browser converts stream times to your local clock.</li>
            <li>
              <strong>Saved moments:</strong>{' '}
              {accountMomentsEnabled()
                ? 'they stay in this browser until you sign in, then your account keeps them.'
                : 'they stay in this browser until you remove them or clear site data.'}
            </li>
            <li>
              <strong>Analytics:</strong> off unless you turn them on in the footer. See{' '}
              <a href="#website-analytics">Website analytics</a>.
            </li>
          </ul>
        </section>

        <h2 id="account">Your account, if you create one</h2>
        <p data-testid="privacy-installation-account">
          <strong>Extension-only connections.</strong> StreamPulse stores a scrambled ID for each browser
          you connect, not a password. In exact terms: the extension generates a random installation
          key and keeps it, its private access credentials and connection state in this browser
          profile. StreamPulse stores an internal account identifier, a one-way hash of the
          installation key, device labels, hashed credentials and their expiry, and creation and
          activity times. The installation account has no account email address or Twitch identity.
          Looking at your status does not create a connection. Continue with Twitch does not
          create an extension-only connection either. A connection you made in an earlier version
          may still be saved in this browser.
          This connection does not sync My Moments: bookmarks, notes and watched history stay in this browser.
        </p>
        <p data-testid="privacy-continue-with-twitch">
          <strong>Continue with Twitch.</strong> Extension sign-in is limited to invited Chrome testers.
          The public store builds do not offer Twitch sign-in. StreamPulse asks Twitch only to confirm who you are.
          Twitch returns a signed, one-time sign-in proof that StreamPulse checks against Twitch's
          public keys. StreamPulse stores a keyed hash of your Twitch user ID, an internal account
          identifier, and creation, sign-in and activity times. Your Twitch display name and picture
          are shown after sign-in but not stored on StreamPulse's servers. On the website, only that
          browser tab keeps them; in the extension, they're kept for the current browser session.
          Either way they're used only to show who is signed in. StreamPulse never receives your
          Twitch password, Twitch email or a Twitch access token. While you're on Twitch's page, this
          tab keeps a one-time sign-in value in session storage; it's removed when you return.
          {supporterChatBadgesEnabled() ? <> {PRIVACY_TWITCH_PLAIN_ID_SENTENCE}</> : null}
        </p>
        <p data-testid="privacy-twitch-follows">
          <strong>Show my Twitch follows.</strong> On the analytics hub you can ask Twitch which
          channels you follow, without a StreamPulse account. Twitch asks whether StreamPulse may read
          the channels you follow (<code>user:read:follows</code>). If you agree, Twitch sends this tab
          an access token in the address it returns to. The page removes the token from the address
          bar right away and reads your follows directly from Twitch. It then asks Twitch to revoke
          the token: as soon as the read ends, or as you leave the page if the read has not ended. A
          token that arrives when this tab did not ask for one, or without that permission, is revoked
          at once and never used. The token and your list never reach StreamPulse's servers. The page
          only compares the list with the live channels the hub already shows.
        </p>
        <p data-testid="privacy-extensions">
          <strong>Extension connections.</strong> Connecting or signing in from the extension stores
          a private device credential in it. Sign out ends that device's access. StreamPulse keeps
          a record of connected extensions: a device label, connection time, hashed credentials and
          their expiry. Devices are listed under Account &amp; devices. Connection records remain
          after access ends; revocation is not account deletion. Testers can
          also connect an extension with a connection code: that stores a short-lived connection
          code, the device label you approve, and a device credential identifier. Approving a device
          does not publish anything about you or start a subscription.
        </p>
        {supporterChatBadgesEnabled() ? <p data-testid="privacy-extension-first-install">
          After a fresh installation, opening Supporter or Account may trigger one silent Twitch
          sign-in attempt without opening a window. If Twitch can confirm an existing authorization
          without interaction, this may connect the account; otherwise you can choose Continue with
          Twitch. Signing out prevents that automatic attempt from repeating. Seen in chat remains
          off until you separately choose to turn it on and confirm its disclosure.
        </p> : null}

        {/* Seen in chat copy only once VITE_SUPPORTER_CHAT_BADGES is on (launch day). */}
        {supporterChatBadgesEnabled() ? (
          <section data-testid="privacy-seen-in-chat">
            <h2 id="seen-in-chat">{PRIVACY_SEEN_IN_CHAT_HEADING}</h2>
            <PrivacySeenInChatBody />
          </section>
        ) : null}

        <h2 id="payments">Payment data, if you subscribe</h2>
        <p>
          This section describes what happens once paid sign-ups open. Until then, no payment is
          taken through StreamPulse.
        </p>
        <p>
          Payments are processed by <strong>Stripe</strong>. Card numbers and CVC are entered on
          Stripe's own hosted pages and go to Stripe — StreamPulse never receives or stores them.
        </p>
        {/* Before paid sales open, verify that deployed account, payment-contact
            handling and retention match this notice. Source alone is not proof. */}
        <p data-testid="privacy-billing-email">
          Stripe asks for a billing email at checkout. Verified payment notifications can send
          StreamPulse that email, your name and billing address. StreamPulse checks the notification's
          signature and removes contact details before saving the new payment notification. For an
          extension-only purchase, it keeps a keyed, one-way hash of the billing email as a recovery
          lookup, rather than the address itself. That lookup does not automatically combine accounts
          or grant Supporter access. Stripe keeps the billing email for receipts and billing.
        </p>
        <p>
          What StreamPulse stores is the identifiers and state needed to know whether your membership
          is paid: a Stripe customer identifier, subscription and invoice identifiers, paid period
          start and end dates, amounts and currency, payment status, and refund or dispute state.
          These identifiers are treated as private financial references; they are never shown
          publicly or attached to a badge or profile.
        </p>
        {supporterWithdrawalEnabled() ? <p data-testid="privacy-withdrawal">
          If you submit an online withdrawal, StreamPulse stores your acknowledgement email, any name
          or purchase date you provide, your request and its submission time to handle it. The mail
          service and private billing inbox receive your email, withdrawal statement, reference and
          request time to deliver the acknowledgement and notify StreamPulse.
          A random request key, but no form details, may be kept in this tab to help retry an interrupted submission.
          Do not include a full card number or security code. The request does not automatically issue a refund.
        </p> : null}
        <p>
          Provider webhook notifications are stored in a durable queue so a payment event is never
          lost or processed twice. The proposed retention for a raw stored notification is about 30
          days after it is successfully processed, with minimal identifiers kept longer for
          de-duplication and audit; unresolved failures are not silently discarded. Server-side
          retention remains governed by operational and financial-record obligations.
        </p>
        <p>
          Chat content, viewing history, saved moments and searched channels are{' '}
          <strong>never</strong> written into billing records or used as evidence in a payment
          dispute. Only payment records and delivery state are used for that.
        </p>

        <h2 id="cookies">Cookies</h2>
        <p>
          StreamPulse does not use advertising, tracking or analytics cookies. Optional website
          analytics are off by default; you can choose to allow them through <strong>Analytics
          preferences</strong> in the website footer. Your choice is saved in localStorage, not a cookie.
        </p>
        {/* The portal reaches the account API same-origin, through the account routes on
            the apex, so these host-only cookies belong to streampulse.stream rather than
            to the API host. The extension never uses them; it holds a device credential. */}
        <p>
          StreamPulse uses three cookies, all strictly necessary. They are set when you use the account pages
          on <code>https://streampulse.stream</code>, which pass your requests to the StreamPulse
          API, and all carry the <code>__Host-</code> prefix, which locks each one to that exact
          HTTPS origin:
        </p>
        <ul>
          <li>
            <strong><code>__Host-pulse_account</code></strong> — your session, set only after you
            confirm a sign-in. <code>Secure</code> and <code>HttpOnly</code>, so page JavaScript
            cannot read it, and <code>SameSite=Lax</code>.
          </li>
          <li>
            <strong><code>__Host-pulse_csrf</code></strong> — a separate value that page JavaScript
            reads and echoes back in a request header, so a third-party site cannot act on your
            behalf. It is deliberately readable and is <em>not</em> a credential on its own.{' '}
            <code>Secure</code>, <code>SameSite=Strict</code>. It expires and is revoked together
            with the session.
          </li>
          <li>
            <strong><code>__Host-pulse_login</code></strong> — set while a sign-in (email link or
            Twitch) is in progress, so it can only be finished in the browser that started it.{' '}
            <code>Secure</code>, <code>HttpOnly</code>, <code>SameSite=Strict</code>, and it expires
            with that sign-in (15 minutes for an email link, 10 for Twitch).
          </li>
        </ul>
        <p>
          Signing out clears all three. StreamPulse sets no cookie for browsing the public site, the
          analytics hub, or the documentation. Content from other companies can set its own, such as
          Twitch's player and Kick's live pictures, described under{' '}
          <a href="#services">External services</a>.
        </p>

        <h2 id="website-analytics">Optional website analytics</h2>
        <p>
          Website product analytics are separate from Twitch reaction analytics and from the browser
          extension. They are <strong>off by default</strong>. If you opt in through <strong>Analytics
          preferences</strong> in the footer, the website sends PostHog a fixed event for a public page
          category and for clicks on Install or Open the Hub. These events help us understand which
          public pages and product links are useful.
          Successful timestamp-link creation adds a fixed tool-completion event. It contains only the
          tool category and a link-built outcome, never your entered link, timestamp or generated URL.
        </p>
        <p>
          After copying a timestamp link, visitors who allowed website analytics can choose to open
          one optional feedback question. Opening, closing and submitting it send fixed feedback events.
          All three include the tool category and the survey's identifier. Submitting adds your Yes or Not yet answer
          and the question.
          A temporary submission identifier prevents duplicate
          responses. Feedback uses the same page-memory identifier as the optional website events;
          no person profile, persistent survey history or free-text answer is created.
        </p>
        <p>
          Events use a random identifier held only in page memory, replaced when the page reloads.
          No person profile is created, and no analytics identifier is saved in cookies or browser
          storage. Events do not include full URLs, query strings, URL fragments, form entries,
          email addresses, account or payment identifiers, Twitch channel names, viewing history,
          searched channels or saved moments. Selected public summaries count only as a channel
          summary or stream recap category, without identifying the channel or stream. Selected tools
          and guides use only tool or guide categories; form inputs and generated links are excluded. Account pages,
          dashboard activity and other channel or stream pages are excluded. Automatic click collection
          and session replay are off.
        </p>
        <p>
          PostHog processes these optional events in its United States region. As with any direct
          network request, your IP address is visible during transmission to the processor; these
          events are configured not to retain the IP address or collect GeoIP location information.
        </p>
        <p>
          For these website events and tool-feedback responses, PostHog’s event retention period is
          six months. PostHog removes expired events in monthly batches once all events from that
          calendar month have expired. Some events can remain for up to about two additional months.
          Backup copies may remain for about two weeks after deletion. This is not an exact 180-day
          deletion deadline.
        </p>
        <p>
          You can turn analytics off at any time in the footer. This stops future events and clears
          the in-memory analytics identifier, but cannot recall events already transmitted. Browser
          Global Privacy Control or Do Not Track signals keep analytics off. Clearing website data
          removes your saved choice and returns analytics to its default-off state. Events already
          transmitted remain subject to the retention window and monthly cleanup described above.
        </p>

        {/* Feedback form: describes the processing in streampulse-backend
            internal/analytics/portal_support_{cases,adapters,outbox,turnstile,retention}.go
            (origin/master fdc99414) and the website form (streamclone-pulse #77).
            OWNER CONFIRMED 2026-10-13 (D33): keep manual deletion for this release.
            Retention below is the backend default
            (PULSE_SUPPORT_RETENTION_ENABLED=false, PULSE_SUPPORT_RETENTION_DAYS unset),
            so nothing is deleted automatically. If a retention period is approved,
            change only the "How long it's kept" paragraph.
            OWNER CONFIRMED 2026-10-13 (D34): backend master 569a7dc uses the reply
            email only as Reply-To for the support email; Linear receives report
            details without it, and Discord masks email addresses. No policy change
            is needed for the existing "used only to answer" sentence.
            The staff Discord sentences match backend PR #164
            (claude/support-intake-hardening-20261009, 7af59e8): kind, short reference,
            case ID, time received and the message text with address-like strings masked
            as [email]; never the reply email. The abuse-limits paragraph matches its
            counters: per-minute keys, and an hourly per-address cap whose Redis keys
            expire after at most two hours. Change these if the backend changes. */}
        <section data-testid="privacy-feedback">
          <h2 id="feedback-form">Feedback form</h2>
          <p data-testid="privacy-feedback-sent">
            <strong>What the form sends.</strong> The private feedback form on streampulse.stream
            needs no account. When you press Send feedback, the website sends the StreamPulse API the
            kind of feedback you picked, your message, a subject line taken from the start of the
            message, a random request ID that keeps a retry from creating a second report, your tick
            on “I consent to submitting this text to StreamPulse support”, and the bot-check token
            described below. If you type an email for a reply, it is sent only together with your
            tick on “I consent to being contacted at this email about this report”. The form doesn't
            ask for your Twitch name or account, attaches no diagnostics, page address or browser
            details, and doesn't save your message in browser storage. The Copy safe diagnostics
            button, shown only when the form is unavailable, copies a summary to your clipboard and
            sends nothing.
          </p>
          <p data-testid="privacy-feedback-stored">
            <strong>What StreamPulse stores.</strong> The StreamPulse API saves each report as a case
            in its database: a case ID, the kind, the subject line, your message, the reply email if
            you gave one, whether each consent box was ticked, the request ID, the case state and the
            time it arrived. A second copy of the case ID, kind, subject, message and reply email is
            saved with the case's email delivery record and stays there after the email is sent. If
            delivery still fails after about two days of retries, a third copy is kept in a
            failed-delivery record. Your IP address is not stored with the case.
          </p>
          <p data-testid="privacy-feedback-delivery">
            <strong>Who reads it.</strong> The case is sent by email, through StreamPulse's outgoing
            mail service, to the StreamPulse team's private support inbox. The email holds the case
            ID, the kind, the subject and your message, and, if you gave a reply email, uses it as
            the reply-to address so the team can answer. Your reply email is used only to answer
            about that report. When enabled, a short notice is also posted to a private
            staff-only Discord channel: the kind of feedback, a short reference, the case ID, the
            time it arrived and your message, with anything in it that looks like an email address
            hidden. Your reply email is never posted there. Nothing sent through the form is posted
            publicly.
          </p>
          <p data-testid="privacy-feedback-turnstile">
            <strong>Bot check.</strong> The form uses Cloudflare Turnstile to tell people from bots.
            The page loads Turnstile from <code>challenges.cloudflare.com</code>, and Cloudflare
            processes your IP address and signals from your browser to run the check; it usually
            shows nothing unless it needs you to click. Turnstile gives the page a one-time token,
            which the StreamPulse API checks with Cloudflare and never logs or stores.
          </p>
          <p data-testid="privacy-feedback-logs">
            <strong>Abuse limits and logs.</strong> To limit abuse, the API counts reports per
            network address. The counters expire within two hours, and the API may also keep the
            address in memory until it next restarts. Neither is stored with the case or written to
            logs. Its logs and metrics for the form record counts and fixed status codes only, never
            your message, your email or the Turnstile token.
          </p>
          <p data-testid="privacy-feedback-retention">
            <strong>How long it's kept.</strong> Automatic deletion of feedback reports is switched
            off until StreamPulse chooses a retention period. Until then, the stored case, its
            delivery record and any failed-delivery record are kept until they are deleted by hand,
            and the email in the support inbox and any staff Discord post are kept until the team
            deletes them. When a period is
            chosen, this page will say what it is.
          </p>
          <p data-testid="privacy-feedback-deletion">
            <strong>Asking for deletion.</strong> To have a report deleted, email{' '}
            <a href="mailto:privacy@streampulse.stream">privacy@streampulse.stream</a> with the case
            ID shown after you sent it, or from the reply email you gave. Deletion is done by hand
            and covers the stored case, its delivery records, the email in the support inbox and
            any staff Discord post.
          </p>
        </section>

        <section data-testid="privacy-extension-feedback">
          <h2 id="extension-feedback">Extension feedback</h2>
          <p>
            If your extension offers Send feedback or Report issue, opening the form sends no
            report. When you send it, the extension gives the StreamPulse API your message,
            category, area and a random request ID to prevent duplicate emails on retry. You can
            choose to include your reply email or technical details (extension version, browser
            family and operating system family), or both. The form attaches no chat, browsing
            history, page address, screenshots or account credentials. Leave sensitive details
            out of your message.
          </p>
          <p>
            The API uses your IP address to limit repeated submissions. The per-address counter
            expires after ten minutes. The server can also keep the address in memory.
            The API sends the report through Resend to the StreamPulse team inbox. Resend uses
            the request ID to recognize retries. The category and area form the subject, and any
            reply email goes in the Reply-To field. The team can read the report and reply if
            you asked. This route creates no website support case or Discord post.
          </p>
          <p>
            The mail services and team inbox may retain copies. We do not promise a fixed
            deletion date. To ask for deletion, email{' '}
            <a href="mailto:privacy@streampulse.stream">privacy@streampulse.stream</a> with the
            approximate time and subject of your report. If you included a reply address, write
            from that address if possible.
          </p>
        </section>

        <h2 id="extension-observes">What the browser extension observes on Twitch</h2>
        <ul>
          <li>The active Twitch page URL, channel login, and stream or VOD identifiers for the tab you are viewing.</li>
          <li>Page-context Twitch metadata needed to resolve the current live stream or VOD for the overlay.</li>
          <li>
            Twitch GraphQL requests performed in the Twitch page context when needed to resolve stream or
            VOD identity for Pulse coverage and backfill flows.
          </li>
          {/* Moment pictures: src/content/momentFrames.ts and momentFrameStore.ts keep
              the stills as object URLs in tab memory; on by default in
              src/shared/storage.ts. A saved moment keeps its one picture in IndexedDB
              (src/shared/momentPictureStore.ts, PICTURE_LIMITS), removed from Settings
              (KeptPicturesOffer in src/ui/SettingsWorkspace.tsx). */}
          <li data-testid="privacy-moment-pictures">
            <strong>Moment pictures</strong>, on by default: while the Pulse panel is open on a live
            stream or VOD and the video is playing, a small still of the Twitch player every few
            seconds, so Top Moments can show what happened. The stills stay in that tab's memory.
            When you bookmark a moment or watch it from History, the extension keeps that one
            picture with the saved moment in this browser's extension storage (up to 300 pictures or
            8 MB; the oldest go first). Pictures are never uploaded. Turning Moment pictures off
            drops the stills at once, and you can remove saved pictures in Settings.
          </li>
          {/* VOD pictures: vod() and vodFrame() in src/content/momentFrames.ts, for a moment
              the tab holds no still of; the reads run in the Twitch page without cookies. */}
          <li data-testid="privacy-vod-frames">
            When the tab has no still of a moment, for example on a past stream, the extension may
            read the VOD's preview pictures and a small, low-resolution copy of the VOD's video from
            Twitch, in your Twitch tab, to show the frame of that moment. These reads go to Twitch;
            StreamPulse receives none of them.
          </li>
          {/* remoteUrl() in src/content/momentFrames.ts: the last try, a plain picture from the API. */}
          <li data-testid="privacy-remote-picture">
            If neither has a picture, the extension may ask StreamPulse for one. That request carries the
            channel, the stream ID, the video ID if there is one and the second of the moment. It carries no
            sign-in and no picture from your player.
          </li>
          {supporterChatBadgesEnabled() ? <PrivacyObservesChatUsernames /> : null}
        </ul>
        <p>
           The extension does not request or transmit Twitch cookies, passwords, Twitch OAuth credentials
           (except the one-time sign-in proof described under Your account, sent{' '}
           {supporterChatBadgesEnabled() ? 'during the first-install check or when you choose Continue with Twitch' : 'only when you choose Continue with Twitch'}), raw chat exports, or chatter identities.
           In earlier beta builds, a beta access key is sent only to the hosted enrollment
           endpoint when you explicitly connect Protect; it is discarded after that request and is not stored
           or sent with later requests. Protect enrollment is not offered in this release. Page-context Twitch requests may
          use your active Twitch browser session through normal browser credential handling. Those requests
          go to Twitch; StreamPulse does not receive your Twitch cookies or Twitch login credentials from
          the extension.
        </p>

        <h2 id="sent">What is sent to StreamPulse</h2>
        <p>
          The extension service worker sends channel login, stream identifiers, and VOD identifiers, as
          applicable, plus aggregate Pulse and coverage requests, to{' '}
          <code>https://api.streampulse.stream</code> so sanitized rollups, coverage state, and analytics
          can be returned.
        </p>
        <p>
          While the Your streamers widget is on screen, the service worker asks StreamPulse for up to 5 of
          those channels&apos; public charts every 2 minutes, one channel per request and without your
          sign-in. The list of channels you added stays in your browser and is never sent as a list.
        </p>
        <p data-testid="privacy-video-hint">
          If an older Protect connection is still saved, the extension can use that connection&apos;s device
          credential to tell StreamPulse which video belongs to a live stream (the channel, stream ID and video
          ID). It is separate from a linked account.
        </p>
        <p>
           Protect enrollment is not offered in this release. Earlier beta builds used a one-time enrollment flow:
           the service worker sent the key only to{' '}
           <code>https://api.streampulse.stream/v1/extension/auth/device</code>, then discarded it.
           For an earlier enrollment, protected watchlist requests use an opaque bearer device token stored locally
           in the extension. The token is never placed in browser sync storage and is not sent to local or custom
           backend origins. Without enrollment, a saved channel is only a browser-sync preference and is not
           represented as server-protected.
        </p>
        <p id="extension-sharing">
          The public store extension for Chrome, Edge and Firefox sends no product usage events
          or crash reports. It has no switches for these uploads. The optional website analytics
          described above are separate. The extension does not embed a Sentry or PostHog SDK.
        </p>

        <h2 id="stored">What is stored in the browser</h2>
        <ul>
          <li>
            <strong>Extension sync storage</strong> (<code>storage.sync</code>) — extension preferences such as theme, color scheme,
            overlay placement, chart range, watchlist entries, the channels you add to Your streamers, and related settings that may sync with your
            browser profile.
          </li>
          <li>
            <strong>Extension session storage</strong> (<code>storage.session</code>) — short-lived Pulse and coverage caches for the current
            browser session and, after the extension signs in with Twitch, your Twitch display name
            and picture for that browser session.
          </li>
          <li>
             <strong>Extension local storage</strong> (<code>storage.local</code>) — server-confirmed Protect sync metadata and
             removal tombstones; a random marker that changes when the device credential changes (the credential
             itself is kept in IndexedDB, below; earlier versions kept it here, and updating moves it and removes
             this copy). If you use a Supporter look on Twitch before Supporter goes on sale, this browser stores
             the time you first did. In version 0.3.3 and earlier, that time starts a 14-day looks trial.
             Newer versions have no end date. They keep the same time only to remember that you turned the free
             looks on, even if your 14 days had passed. It stays until you uninstall the extension, is not sent
             to StreamPulse and does not create a paid subscription. Optional debug log entries
             are stored only when debug logging is enabled. The one-time beta key is not
             stored.
          </li>
          <li>
            <strong>Extension local storage</strong> (<code>storage.local</code>), panel and recap state — how you arranged the
            live panel and the widget you picked for its top; for each live channel, where its count of new moments
            starts (the broadcast, the stream position and when Pulse was last open); the chat spikes you were there
            for on each channel&rsquo;s latest stream, which the recap counts; whether a review request has been shown
            (a count of up to 3 saves, with no channel or moment); while you try a Supporter look, which look and when
            the try ends; and whether picking a wallpaper also picks its paint. It also holds the last past stream
            you opened (channel, stream ID, video ID and when), used for 15 minutes and kept until you open another;
            the moment a StreamPulse link last took you to (the same details, its time and title), used for 2 minutes
            and removed the next time you open a past stream; and which version&rsquo;s update notice you&rsquo;ve seen. None of it is synced or sent to
            StreamPulse; uninstalling the extension deletes it.
          </li>
          <li>
            <strong>Extension local storage</strong> (<code>storage.local</code>), last stream&rsquo;s emotes — while you
            watch a live channel with the Pulse panel open, the names, picture addresses and use counts of that
            stream&rsquo;s top emotes (up to 8), the channel&rsquo;s name and the date, so Settings can draw the Emotes
            backgrounds and say whose stream they came from. While you stay on that channel they update about
            once a minute. Changing channels or opening another tab can replace them sooner. Nothing is saved from incognito windows. They are never synced or sent to
            StreamPulse; Forget in Settings or uninstalling the extension deletes them.
          </li>
          <li>
            <strong>Extension IndexedDB</strong> (<code>pulse-account-private-v1</code>) — private
            account and device credentials, an installation setup key and connection state, a pending
            appearance choice, and payment or recovery progress needed to resume an interrupted action.
            These records stay in extension-only storage, not browser sync storage, and Twitch page
            scripts cannot read them. Signing out removes active access; limited retry records may
            remain to finish revocation or prevent duplicate payments. Uninstalling removes this
            installation's browser storage. Neither action cancels a subscription or deletes the server account.
          </li>
          <li>
            <strong>Extension IndexedDB</strong> (<code>pulse-my-moments-v1</code>) — My Moments data
            kept in this browser profile: the moments you watch when you turn on history (off by
            default, up to 1,000 from the period you choose), the notes you add to saved moments, and
            bookmarks you save while no account is linked (channel, stream or VOD, time offset and label).
            These records do not sync through your browser profile. If you use the Chrome Web Store build
            (including in Brave) or the Edge Add-ons build, you can turn on account history sync for a
            previously linked StreamPulse account. When you turn it on and the service supports sync,
            the extension sends eligible watched jumps to StreamPulse. Notes and saved pictures stay in this browser.
            Incognito windows neither read these records nor add to them. Removing a save, clearing
            history in My Moments or uninstalling the extension deletes the local copy. Bookmarks saved while
            an account is linked are stored by StreamPulse with that account.
          </li>
          <li>
            <strong>Portal localStorage</strong> — stores public hub/analytics cache entries keyed by
            backend URL and activity window (<code>sp:publicHub:v1:…</code>, a hub copy that may be shown,
            marked as cached, for up to about 6 hours, and the Hub's Top moments rows from the last 24
            hours; <code>sp:publicHubProjection:v1:…</code>, Moments and ticker copies used for about 10
            minutes), Twitch game cover picture addresses for games the site's own list lacks
            (<code>sp:gameArt:v1</code>, kept up to 7 days), browser-saved moments and any notes you add to them
            (<code>streampulse.saved-moments.v2</code>; an older <code>v1</code> copy may remain after
            migration), your optional website analytics choice, and your chart Scroll zoom choice
            (<code>sp.chart.scrollZoom.v1</code>).
            {nativeClipsEnabled() ? <> It also keeps the clips you save and their labels (<code>streampulse.saved-clips.v1</code>).</> : null}
            {' '}After you sign in, it keeps the time of that sign-in, with no account details, so other
            open tabs notice it (<code>pulse.account.signedInAt.v1</code>, removed on sign-out); while a
            sign-in that returns you to a page, such as billing, is in progress, it keeps that page's
            address (<code>pulse.account.billingReturn.v1</code>, used for at most 15 minutes and
            removed when a sign-in finishes).
            {' '}{accountMomentsEnabled()
              ? <>After you sign in, this browser's saved moments and notes are sent to your account once,
                and the saved list above then shows the account's copy. A second key keeps a one-way tag of
                the account, each save's ID on the account and any changes still waiting to send
                (<code>streampulse.account-saves.v1</code>). Signing out first sends waiting changes,
                then clears both from this browser; your account keeps what it received. If changes
                cannot be sent, sign-out stops and asks first: signing out anyway clears them from this
                browser without sending them, so they are lost.</>
              : <>Saved moments and notes are not synced to your account and remain on this browser after
                sign-out.</>}
            {' '}Clearing site data for streampulse.stream removes these keys.
          </li>
          <li>
            <strong>Portal sessionStorage</strong> — while a Twitch sign-in is in progress, the
            one-time sign-in value and the page to return to (<code>pulse.account.twitchFlow.v1</code>,
            removed when you return); after a Twitch sign-in, the Twitch display name and picture shown
            for that tab (<code>pulse.account.twitch.v1</code>, removed on sign-out); during a
            “Confirm it’s you” check, the action you asked for, the page to return to, when you asked
            and a one-way tag of the account, never its ID (<code>pulse.account.stepUp.v1</code>, used
            for at most 15 minutes and removed when you return to that page); copies of Hub moment lists for this tab
            (<code>sp:bucketMoments:v2:…</code>, used for up to 30 minutes); a one-time marker that
            this tab already reloaded after a site update (<code>sp:staleBuildReload:v1</code>);
            {supporterWithdrawalEnabled() ? <> when you send the online withdrawal form, a random key
            for that request, never what you typed (<code>streampulse.withdrawal.pending-id</code>,
            removed once StreamPulse receives the request);</> : null} and, while Show my
            Twitch follows is in progress, a one-time sign-in value and the page to return to
            (<code>sp.twitchFollows.pending</code>, removed when you come back from Twitch and ignored
            after 15 minutes). After it, the tab keeps your Twitch login and display name, the logins
            of up to 3,000 channels you follow, Twitch's total count and when they were read
            (<code>sp.twitchFollows.v1</code>). These stay until you choose Forget or close the tab; a
            browser that restores or duplicates the tab can bring them back with it. In local development
            builds only, it may also hold a developer backend URL override
            (<code>sp.backendUrlOverride</code>); production portal builds do not apply session backend
            overrides. Clearing site data removes session keys as well.
          </li>
        </ul>

        <h2 id="services">External services that receive data</h2>
        <ul>
          <li>
            <strong>StreamPulse API</strong> — the hosted analytics service at{' '}
            <code>https://api.streampulse.stream</code>.
          </li>
          <li>
            <strong>Resend (transactional email)</strong> — receives a tester's email address and the
            sign-in message to deliver tester sign-in links. We also use Resend for account
            notices and <a href="#extension-feedback">extension feedback</a>. The mail forwarding
            and inbox providers receive the report to deliver it to the team. We do not use
            these messages for marketing. Open and click tracking are switched off for tester
            sign-in links and account notices.
          </li>
          <li data-testid="privacy-third-party-turnstile">
            <strong>Cloudflare Turnstile (feedback form bot check)</strong> —{' '}
            {supporterWithdrawalEnabled() ? 'on the feedback form and online withdrawal form' : 'only on the feedback form'}.
            Cloudflare processes your IP address and browser signals to tell people from bots,
            as described under Feedback form.
          </li>
          {supporterWithdrawalEnabled() ? <li data-testid="privacy-third-party-withdrawal-mail">
            <strong>Withdrawal mail service and billing inbox</strong> — receive your email address,
            withdrawal statement, request reference and submission time to deliver the acknowledgement
            and notify StreamPulse.
          </li> : null}
          <li data-testid="privacy-third-party-support-mail">
            <strong>Outgoing mail service and support inbox (feedback form only)</strong> — the email
            provider StreamPulse uses to send feedback reports, and the provider that hosts
            StreamPulse's private support inbox, receive the case ID, kind, subject, message and any
            reply email in order to deliver and hold the report, as described under Feedback form.
          </li>
          <li>
            <strong>Stripe (payments)</strong> — only if you subscribe to Supporter. Stripe receives
            your payment details directly and acts as the payment processor; StreamPulse receives
            payment status and identifiers back, not card data. Billing details in Stripe's
            notifications are handled as described under Payment data. See{' '}
            <Link to={REFUNDS_PATH}>cancellation and refunds</Link> for how billing is handled.
          </li>
          <li data-testid="privacy-third-party-twitch">
            <strong>Twitch</strong> — page context and GraphQL used to identify streams and VODs on
            twitch.tv, and, {supporterChatBadgesEnabled() ? 'during the first-install check or when you choose Continue with Twitch' : 'only when you choose Continue with Twitch'}, Twitch's sign-in service, which
            confirms your Twitch user ID
            to StreamPulse. If you disconnect StreamPulse in your Twitch settings, Twitch sends
            StreamPulse a notification with your Twitch user ID, which StreamPulse uses only to sign
            that account out everywhere and does not store. Show my Twitch follows sends your browser
            to Twitch's sign-in page and reads your follows from Twitch's API with the token Twitch
            gave the tab; StreamPulse's servers are not involved.
            {supporterChatBadgesEnabled() ? <> {PRIVACY_TWITCH_THIRD_PARTY_SEEN_IN_CHAT}</> : null}
          </li>
          <li data-testid="privacy-third-party-twitch-website">
            <strong>Twitch's player and pictures on this website</strong> — on a session page, picking a
            minute, or opening a link to one, on a larger screen with a mouse or trackpad loads Twitch's
            player from Twitch, paused, unless data saver is on. Otherwise it loads only when you ask for
            it. The player tells Twitch which video and minute it opens, and can set and read its own
            cookies, which StreamPulse cannot see. Stream, channel and game pictures load straight from
            Twitch, or from the Amazon network that serves Twitch's video previews. They see your IP
            address, your browser details and which pictures loaded, as with any web request. They may also
            see that the request came from this site, but not the address of the page you are on.
          </li>
          {/* Busiest now's <img> tags: no Referer, no crossorigin (Kick refuses it), so Kick's own cookies go both ways.
              1 Jan 2027: its live pictures set two of Cloudflare's (__cf_bm, _cfuvid), its channel pictures none. */}
          <li data-testid="privacy-third-party-kick">
            <strong>Kick</strong> — when the Hub shows pictures of Kick channels under Busiest now, your
            browser loads them straight from Kick. Kick sees your IP address, your browser details and
            which pictures loaded, as with any web request, but not the address of the page you are on.
            Kick's live pictures can also set cookies that Kick's network uses to tell people from bots
            and to limit traffic, and your browser may send Kick any cookies it already holds for Kick.
            StreamPulse cannot read those cookies, and its servers send Kick nothing about your visit.
          </li>
          <li data-testid="privacy-third-party-emotes">
            <strong>Emote CDNs</strong> — image assets from providers such as 7TV, Twitch CDN, BetterTTV,
            and FrankerFaceZ when the overlay or this website displays emote art in the browser. The
            provider sees your IP address, your browser details and which emotes loaded, as with any web
            request. On this website it may also see that the request came from this site, but not the
            address of the page you are on.
          </li>
          <li>
            <strong>PostHog (optional website analytics)</strong> — receives the minimal public website
            events described above only after you opt in. Processing is in the United States; no
            session replay or person profiles are enabled.
          </li>
          <li data-testid="privacy-third-party-discord">
            <strong>Discord (feedback form only, when enabled)</strong> — when StreamPulse turns it
            on, each feedback report's kind, short reference, case ID, time received and message
            (with any email address in it hidden) are posted to a private staff-only Discord
            channel, as described under Feedback form. Your reply email is never posted there.
          </li>
          <li data-testid="privacy-third-party-sentry">
            <strong>Sentry (error monitoring)</strong> — when a public page of
            streampulse.stream hits an error, the website sends Sentry, in the United States, an
            error report: the kind of error, where in the site's code it happened, the site
            version and the page route, with channel names and stream IDs replaced by
            placeholders. Free-form error text is dropped, and no account, cookie, form entry or
            request body is attached. Account pages have it off. Your IP address is seen by Sentry
            while a report is sent, as with any web request, and is not stored. The public store extension sends no crash reports to Sentry.
          </li>
        </ul>
        <p>
          All executable JavaScript for the extension is packaged with the extension. The extension does not
          download or evaluate remotely hosted JavaScript or WebAssembly for product logic.
        </p>

        <h2 id="purpose">Purpose</h2>
        <p data-testid="privacy-purpose">
          Data is used to provide Pulse overlays on Twitch, honest coverage and backfill status, and public
          aggregate analytics. Account data is used to sign you in and, if you subscribe, to know whether
          your membership is paid. Feedback reports, and any reply email you give with one, are used only
          to read and answer that report and to fix the problem it describes. Data is not sold, used for advertising, or used for unrelated profiling.
        </p>

        <h2 id="retention">Retention and deletion</h2>
        <p>
          Browser settings and optional debug logs remain until you clear them or uninstall the
          extension. Short-lived chart copies go when the browser session ends. Uninstalling removes browser storage for that installation; it does not itself delete
          server-side aggregate rollups or operational logs.
        </p>
        <p>
          A protected watchlist row is server-side state, separate from the browser-sync saved list. Removing
          a channel records a local removal tombstone until the server confirms deletion; temporary DELETE
          failures are retried. Server rows that are merely absent from local sync are not deleted. Revoking
          the device token prevents further authenticated access and removes the token's ability to manage
          Protect; token expiry and revocation are enforced by the StreamPulse backend.
        </p>
        <p>
          Server-side retention is governed by StreamPulse backend and operations configuration. This policy
          does not claim a fixed public retention period for protected watchlist rows, rollups, or operational
          logs. Browser removal and token revocation do not retroactively erase aggregate analytics.
        </p>
        <p>
          <strong>Account and billing records.</strong> Signing out or uninstalling does not by itself
          delete the server account. An extension-only account has no account email address. For
          account-data requests, contact <a href="mailto:privacy@streampulse.stream">privacy@streampulse.stream</a>;
          do not send private device credentials. Account deletion and subscription cancellation are
          different actions. Payment records may need to remain where financial-record or tax
          obligations require them. An unconfirmed email sign-in expires after 15 minutes, and a Twitch
          sign-in after 10. See{' '}
          <Link to={REFUNDS_PATH}>cancellation and refunds</Link>.
        </p>

        <p>
          <strong>Feedback reports.</strong> For retention and deletion requests, see the{' '}
          <a href="#feedback-form">website feedback form</a> or{' '}
          <a href="#extension-feedback">extension feedback</a>, depending on where you sent your report.
        </p>

        <h2 id="chrome-web-store">Chrome Web Store limited use</h2>
        <p>
          User data collected through the extension is used only to provide or improve user-facing
          StreamPulse features. It is not sold or used for advertising or unrelated profiling. Transfers
          needed to operate the product include the StreamPulse API, Twitch page-context requests, and the
          emote image CDNs described above. Portal error monitoring, when enabled for the website build, is
          separate from the extension package.
        </p>

        {/* Pilot-only and not-yet-shipped features, kept in full but folded away like every
            section here, so the policy reads as what this release does (audit row 1, Aron 11-02). */}
        <h2 id="pilot">Pilot and future features</h2>
        <p>Email sign-in, described below, is for invited testers.</p>
        <p>
          {supporterChatBadgesEnabled()
            ? 'The extension uses Twitch sign-in to confirm your Twitch user ID; a fresh installation may try one silent check as described above.'
            : 'The extension uses Twitch sign-in only to confirm your Twitch user ID, when you choose Continue with Twitch.'}{' '}
          Protect enrollment is not offered in this release. Earlier beta enrollment
          used a beta access key once to create a local device credential.
        </p>
        <p>
        <strong>Tester email sign-in.</strong> During the private pilot, invited testers can sign in
        by emailed link. A tester account stores the email address, an internal account identifier,
        and timestamps for creation and sign-in; there is no password, no name field and no
        profile. When you request a link, StreamPulse stores a hash of a single-use secret — not
        the secret itself — with a 15-minute expiry, and emails you a link containing it. The
        secret travels in the link's <strong>URL fragment</strong> (after the <code>#</code>), which
        browsers do not send to the server or include in a <code>Referer</code> header, so it is
        not written into server logs. Confirming a sign-in requires the same browser that
        requested it. A tester's email is used for sign-in links and for notices about the account
        or subscription. It is not used for marketing, and it is not sold, shared or used to build
        an advertising profile.
        </p>
        <p>
        Testers can link Twitch to the same account. Linking needs a sign-in from the last 10
        minutes plus a fresh Twitch sign-in, and never combines two accounts.
        </p>
        <p>Invited testers may use a separate email account.</p>

        <h2 id="contact">Contact</h2>
        {/* OWNER CONFIRMED 2026-10-13 (D35): Aron answers billing, cancellation
            and refund requests within 7 days. Private mailbox routing is ops-owned. */}
        <p data-testid="privacy-contact">
          For privacy or legal questions, email{' '}
          <a href="mailto:privacy@streampulse.stream">privacy@streampulse.stream</a> or visit the{' '}
          <Link to="/help">Help page</Link>. That mailbox is privacy, legal and billing only —
          not routine product support.
        </p>
        <p>Aron answers billing, cancellation and refund requests within 7 days.</p>

        <h2 id="related">Related documents</h2>
        <p>
          <Link to={TERMS_PATH}>Terms of use</Link> ·{' '}
          <Link to={REFUNDS_PATH}>Cancellation and refunds</Link> ·{' '}
          <Link to={SUPPORTER_PATH}>Supporter</Link>
        </p>

        <h2 id="changes">Changes</h2>
        <p>Material changes to this policy will be reflected on this page with an updated date.</p>
        </LegalSections>
      </DocPage>
    </PublicLayout>
  )
}
