import { Link, useLocation } from 'react-router-dom'
import { Puzzle } from 'lucide-react'
import { PublicLayout } from '../../ui/components/PublicLayout'
import '../account/account.css'

/** A return URL is untrusted; only the extension's server projection confirms payment. */
export default function SupporterThanks() {
  const cancelled = new URLSearchParams(useLocation().search).get('cancelled') === '1'
  return <PublicLayout><section className="pulse-account" aria-label="Supporter checkout return" data-testid="supporter-checkout-return">
    <p className="pulse-account-kicker"><Puzzle size={16} aria-hidden="true" /> Pulse Supporter</p>
    {cancelled ? <>
      <h1>You left checkout</h1>
      <p className="pulse-account-intro">If you didn’t finish paying, you can start again any time from Account &amp; Supporter in StreamPulse settings.</p>
    </> : <>
      <h1>Thanks for choosing Supporter</h1>
      <p className="pulse-account-intro">Your extension will check its status and update by itself. Open Account &amp; Supporter in StreamPulse settings to see your membership. You can close this tab.</p>
    </>}
    <p className="pulse-account-meta">This page can’t see payments. Your extension shows your real status.</p>
    <footer className="pulse-account-footer"><p>Your free Pulse tools stay available.</p><nav aria-label="Checkout help"><Link className="pulse-account-button pulse-account-primary" to="/help">Help</Link>{cancelled ? null : <Link to="/refunds">Cancellation &amp; refunds</Link>}</nav></footer>
  </section></PublicLayout>
}
