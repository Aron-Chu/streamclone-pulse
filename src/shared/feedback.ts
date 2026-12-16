export const FEEDBACK_AREAS = {
  general: 'General', panel: 'Pulse panel', chart: 'Stream activity', streams: 'Past streams',
  moments: 'My Moments', clips: 'Stream clips', replay: 'Replay',
} as const
export type FeedbackArea = keyof typeof FEEDBACK_AREAS
export type FeedbackBody = {
  id: string
  category: 'bug' | 'idea' | 'other'
  area: FeedbackArea
  message: string
  reply?: string
  details?: string
}
export const feedbackArea = (v: unknown): v is FeedbackArea =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(FEEDBACK_AREAS, v)

export function feedbackBody(value: unknown): value is FeedbackBody {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const v = value as Record<string, unknown>
  return Object.keys(v).every(key => ['id', 'category', 'area', 'message', 'reply', 'details'].includes(key))
    && typeof v.id === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v.id)
    && (v.category === 'bug' || v.category === 'idea' || v.category === 'other')
    && feedbackArea(v.area)
    && typeof v.message === 'string' && !!v.message.trim() && v.message.length <= 4000 && new TextEncoder().encode(v.message).length <= 4000
    && (v.reply === undefined || typeof v.reply === 'string' && v.reply.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.reply))
    && (v.details === undefined || typeof v.details === 'string' && /^v[\d.]{1,24} \/ (Chrome|Edge|Firefox|Other) \/ (Windows|macOS|Linux|ChromeOS|Other)$/.test(v.details))
}
