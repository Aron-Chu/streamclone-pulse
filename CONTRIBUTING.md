# Contributing to StreamPulse

## Share a wallpaper idea

[Open the wallpaper form](../../issues/new?template=wallpaper.yml), drop in a sketch or screenshot of your own design and describe it in a sentence. A rough sketch is enough. The issue is public, so crop out personal details. A maintainer reviews each idea before deciding what to build.

## Help with words or bugs

- For a translation, point to the sentence in the README and suggest how you would say it.
- [Report a bug](../../issues/new?template=bug_report.yml) with your browser, what you did, what you expected and what happened. Hide names, messages and account details in screenshots.
- Report security issues privately through [SECURITY.md](SECURITY.md).

## Send a change

Fork the repo, clone your fork and create a branch. Use your own Git identity. For a large change, open an issue first so we can agree on the scope.

Use Node.js 22.12 or later in the 22.x series. From the repo root, run `npm ci` and `npm run build:packages`.

- **Extension** — Run `npm run typecheck`, `npm test` and `npm run build`. To try the build, [load the extension from `dist/`](README.md#build-from-source).
- **Website** — In `streampulse-web/`, run `npm ci` and `npm run dev`. Check your change with `npm test` and `npm run build:ci`.
- **Documentation** — Preview the Markdown and check the links and examples.

Keep each pull request focused. Explain what changed and how you checked it. Include a screenshot for visible changes. Keep credentials, private logs and chat messages out of submissions.

Contributions use the [Apache 2.0 license](LICENSE). Please follow the [code of conduct](CODE_OF_CONDUCT.md).
