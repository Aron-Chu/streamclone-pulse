# How StreamPulse gets its numbers

A private backend reads public Twitch chat and keeps per-minute counts, never the message text.

The chart shows how many messages and emotes appeared each minute. A peak marks a busy minute. Viewer counts come from Twitch and can appear even when chat counts are missing.

## Reading the chart

| What you see | What it means |
| --- | --- |
| Zero | We measured that minute and counted no activity for that line. |
| A gap | We have no measurement for that part of the stream. |
| A late start | Coverage began after the stream started. |
| A shorter time range | Only part of the requested history is available. |

The Hub covers a selection of channels. Its totals describe those channels during the time shown. A channel can be live on Twitch without appearing here.

## Missing the start of a stream?

If Twitch has a replay with chat, **Load missed moments** may fill earlier gaps. If the replay is still being prepared, try again later. When chat replay is unavailable, earlier minutes may stay blank.

Jumping to the start of a video changes playback. The chart still shows only the minutes StreamPulse measured.

## Protect a channel (design requirements)

Protect requests tracking from the start of future streams. It cannot fill a gap in the current stream. Offer it only when the signed-in viewer can manage a watchlist. Explain the scope before enrollment and let the viewer remove protection.

Show a channel as protected only after the viewer's watchlist confirms `alwaysTrack=true`. A failed save must leave the previous state intact and offer a retry. On the next stream, check `trackedFromStart` separately before claiming coverage from the start. If tracking began late, show the measured interval and offer replay backfill only where available.
