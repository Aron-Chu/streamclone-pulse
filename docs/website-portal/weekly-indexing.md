# Weekly indexing

A small weekly loop to get new public pages found by search engines. It adds
no automation to the deploy and doesn't change the sitemap rules
(`scripts/sitemap-lastmod.mjs` only dates pages that state their own date).

## Every production deploy

From `streampulse-web`, after `npm run pages:deploy:prod` and its smoke:

```bash
npm run indexnow             # lists new, removed and re-dated sitemap URLs
```

Review the paths first. Only after Aron approves submission, run `npm run indexnow -- --submit` from the same checkout. A new checkout has no saved baseline. Acceptance does not guarantee indexing.

- IndexNow reaches Bing, Yandex, Seznam, Naver and Yep. Google doesn't use it.
- The key is `public/<key>.txt`. `--submit` refuses until the live site serves
  that file, so the first submit comes after the first deploy that carries it.
- The script compares the live sitemap with the copy saved at the last accepted
  submit (`.indexnow/last-sitemap.xml`, local and gitignored). With no saved
  copy, it sends every sitemap URL once.
- When a page's text changed but its sitemap entry didn't, add
  `--url https://streampulse.stream/<path>` (repeatable).

## Every week

1. **Ship 1 to 3 pages.** Use reviewed recaps (`content/recap-pilot.json`,
   following `content/recap-pilot.README.txt`) or a guide. Pick recaps from the
   last few days: hosted data removes streams and moments after 30 days.
2. **Deploy**, then run the IndexNow step above.
3. **Google:** in Search Console, use URL Inspection → Request indexing for each
   new URL. Google has no submit API for ordinary pages, and its sitemap ping
   endpoint is retired.
4. **Check last week's pages** in Search Console (URL Inspection or Pages).
   Write down any that are "Discovered" or "Crawled – currently not indexed"
   and fix the page itself (unique text, internal links from the home page and
   guides). Don't resubmit them unchanged.

## Don't

- Submit pages that didn't change. IndexNow is for added, changed or removed
  URLs.
- Add a build date to `<lastmod>`. It restamps unchanged pages on every deploy.
