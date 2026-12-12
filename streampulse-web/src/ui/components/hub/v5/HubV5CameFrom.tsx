import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeft, Globe, X } from 'lucide-react'
import { HUB_CAME_FROM_WORDS } from '../../../../lib/siteLanguageWords'
import { readHubCameFrom } from '../../../../lib/siteLocales'

/**
 * Above the Hub's heading for a visitor who came from a translated page (board
 * 6 Dec ★H1): in their language, the Hub is English for now, and the way back.
 * It comes from the link's history state, so a reload keeps it, a shared Hub
 * link never shows it, and × clears it from this visit.
 */
export function HubV5CameFrom({ onDismiss, page = false }: { onDismiss: () => void; page?: boolean }) {
  const location = useLocation()
  const navigate = useNavigate()
  const cameFrom = readHubCameFrom(location.state)
  if (!cameFrom) return null
  const words = HUB_CAME_FROM_WORDS[cameFrom.locale]

  const dismiss = () => {
    const state: Record<string, unknown> = { ...(location.state as Record<string, unknown>) }
    delete state.cameFrom
    navigate(
      { pathname: location.pathname, search: location.search, hash: location.hash },
      { replace: true, state: Object.keys(state).length ? state : null, preventScrollReset: true },
    )
    onDismiss()
  }

  return (
    <div className={page ? 'language-return' : 'hv5-came'} role="note" lang={cameFrom.locale}>
      <Globe className="hv5-came__icon" size={15} aria-hidden="true" />
      <span className="hv5-came__note">{page ? words.page : words.note}</span>
      <Link className="hv5-came__back" to={cameFrom.path} hrefLang={cameFrom.locale}>
        <ArrowLeft size={14} aria-hidden="true" />
        {words.back}
      </Link>
      <button type="button" className="hv5-came__close" aria-label={words.close} onClick={dismiss}>
        <X size={15} aria-hidden="true" />
      </button>
    </div>
  )
}
