/** A link to the Twitch help article a guide's facts come from. */
const ARTICLES = {
  vod: ['video-on-demand', 'Twitch’s VOD help'],
  data: ['requesting-your-data-from-twitch', 'Twitch’s data request help'],
} as const

export function TwitchSource({ of }: { of: keyof typeof ARTICLES }) {
  const [slug, name] = ARTICLES[of]
  return <a href={`https://help.twitch.tv/s/article/${slug}`} rel="noopener noreferrer">{name}</a>
}
