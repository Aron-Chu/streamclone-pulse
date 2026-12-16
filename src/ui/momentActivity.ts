import { t } from './uiText.ts'
import type { LiveHeatPoint } from '@streampulse/pulse-core'
import { formatCount } from './mostReacted.ts'

type MomentMetrics = Pick<
  LiveHeatPoint,
  'chatCount' | 'emoteCount' | 'viewerCount' | 'chatCountUnknown' | 'emoteCountUnknown' | 'missing'
>

/** A moment's minute, as the site writes it: '44.7K viewers · 1,204 chat/min · 340 emotes/min' (Z09). */
export function formatMomentMetricsLine(point: MomentMetrics): string {
  return momentMetricsParts(point).join(' · ')
}

/**
 * The same line's figures, viewers first; a narrow list row drops them from the front (item 4).
 * Guardrail policy: an unread minute says "No chat read", and with nothing above 0
 * a measured count shows 0 while a left-out one shows "—", as the minute card writes it.
 */
export function momentMetricsParts(point: MomentMetrics): string[] {
  const parts: string[] = []
  const viewers = point.viewerCount ?? 0
  const chat = point.chatCount ?? 0
  const emotes = point.emoteCount ?? 0
  if (viewers > 0) parts.push(`${formatCount(viewers)} ${t('viewers')}`)
  if (point.missing) return [...parts, t('No chat read')]
  if (chat > 0) parts.push(`${formatCount(chat)} ${t('chat/min')}`)
  if (emotes > 0) parts.push(`${formatCount(emotes)} ${t('emotes/min')}`)
  if (parts.length) return parts
  return [
    `${point.chatCountUnknown ? '—' : '0'} ${t('chat/min')}`,
    `${point.emoteCountUnknown ? '—' : '0'} ${t('emotes/min')}`,
  ]
}
