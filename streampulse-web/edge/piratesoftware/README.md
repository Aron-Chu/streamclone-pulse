# PirateSoftware HTML refresh

Build and test from `streampulse-web` with the portal's installed dependencies.

```sh
node scripts/build-piratesoftware-edge.mjs
node --test scripts/piratesoftware-edge.test.mjs
```

The entry point shares the portal's finished-stream checks and summary component.
The first request to the approved static document starts a Durable Object alarm.
The alarm checks the sanitized portal API every five minutes and stores the next
qualifying aggregate. The same canonical URL serves the latest HTML to anyone
who requests it. The origin's dated reviewed snapshot remains the fallback.

The Wrangler file configures the Worker and the single Durable Object class.
The production route is established separately under the protected SDLC
amendment. Verify the indexable Pages origin first. Select only the exact
zone route `https://streampulse.stream/analytics/piratesoftware` and bind it to
the approved Worker. Verify queryless GET and HEAD, a stream timeline and an
unrelated channel. Cloudflare exact zone routes apply to the queryless URL.
Remove the mapping to return this URL to its normal Pages response.
