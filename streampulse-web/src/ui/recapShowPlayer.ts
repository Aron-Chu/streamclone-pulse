/** Twitch's player needs 400 by 300 px of clear screen, and the picture has that beside the words from this width up. */
export const PLAYER_ROOM = '(min-width: 900px)'

/**
 * Plays a recap's replay where its picture is (the page is written by scripts/recap-pilot.mjs). Each play link is a
 * plain link to the replay on Twitch, so without the room or without this code it opens Twitch. Nothing is asked of
 * Twitch's player until the reader presses play, and there is one player at a time.
 */
export function playRecapHere(host: HTMLElement): () => void {
  const stage = host.querySelector<HTMLElement>('[data-recap-stage]')
  if (!stage) return () => {}
  let player: HTMLElement | null = null
  let opener: HTMLElement | null = null
  const close = () => {
    player?.remove()
    player = null
    stage.removeAttribute('data-playing')
  }
  const play = (event: MouseEvent) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[data-recap-play]') : null
    if (!link || !host.contains(link) || !window.matchMedia(PLAYER_ROOM).matches) return
    const url = new URL(link.href)
    const video = /^\/videos\/(\d+)$/.exec(url.pathname)?.[1]
    const time = url.searchParams.get('t')
    if (!video || !time) return
    event.preventDefault()
    close()
    opener = link
    player = document.createElement('div')
    player.className = 'recap-show__player'
    const label = document.createElement('p')
    label.textContent = `Playing from ${link.dataset.recapPlay ?? ''}`
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'btn btn-secondary'
    button.textContent = 'Close'
    button.addEventListener('click', () => { close(); opener?.focus() })
    const frame = document.createElement('iframe')
    frame.title = `Twitch replay from ${link.dataset.recapPlay ?? ''}`
    frame.allow = 'autoplay; fullscreen'
    frame.src = `https://player.twitch.tv/?${new URLSearchParams({ video: `v${video}`, time, parent: window.location.hostname, autoplay: 'true' })}`
    player.append(label, button, frame)
    stage.append(player)
    stage.setAttribute('data-playing', '')
    button.focus({ preventScroll: true })
    stage.scrollIntoView({ block: 'nearest' })
  }
  host.addEventListener('click', play)
  return () => { host.removeEventListener('click', play); close() }
}
