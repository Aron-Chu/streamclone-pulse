# Contributing to StreamPulse

[StreamPulse](https://github.com/Aron-Chu/streamclone-pulse) is a public project.
Forks and pull requests are welcome. For help using the extension, see [Support](SUPPORT.md).

The browser stores offer [0.3.0](https://github.com/Aron-Chu/streamclone-pulse/releases/tag/v0.3.0).
Version 0.3.1 is a local candidate. Include your browser, version, installation
source and commit if known when reporting a problem. A feature in source can
still depend on a disabled flag or a separate service rollout.

## Share a wallpaper idea

[Open the wallpaper form](../../issues/new?template=wallpaper.yml), drop in a sketch or screenshot of your own design and describe it in a sentence. A rough sketch is enough. The issue is public, so crop out personal details. A maintainer reviews each idea before deciding what to build.

## Help with words or bugs

- For a translation, point to the sentence in the README and suggest how you would say it.
- [Report a bug](../../issues/new?template=bug_report.yml) with your browser, what you did, what you expected and what happened. Hide names, messages and account details in screenshots.
- Report security issues privately through [SECURITY.md](SECURITY.md).

## Send a change

Fork the repo, clone your fork and create a branch. Use your own Git identity. For a large change, open an issue first so we can agree on the scope.

Read [`AGENTS.md`](AGENTS.md) and [`docs/pulse-extension/contracts/README.md`](docs/pulse-extension/contracts/README.md) before changing diagnostics, support, or analytics surfaces.

Use Node.js 22.x (22.12 or later) and npm. From the repo root, run `npm ci --ignore-scripts` and `npm run build:packages`. No private checkout or package token is required.

- **Extension** — Run `npm run typecheck`, `npm test` and `npm run build`. To try the build, [load the extension from `dist/`](README.md#build-from-source).
- **Website** — From the repository root, run `cd streampulse-web`, then `npm ci --ignore-scripts` and `npm run dev`. Check your change with `npm test` and `npm run build:ci`.
- **Documentation** — Preview the Markdown and check the links and examples.

Keep each pull request focused. Explain what changed and how you checked it. Include a screenshot for visible changes. Keep credentials, private logs and chat messages out of submissions.

When you touch packaging or store targets, also run the relevant
`npm run validate:package*` / `package:*` scripts.

Open a pull request, resolve review conversations and wait for the required
`CI` check on the latest commit. See
[`docs/pulse-extension/ruleset-recovery.md`](docs/pulse-extension/ruleset-recovery.md)
(owner recovery only).

Contributions use the [Apache 2.0 license](LICENSE). Please follow the [code of conduct](CODE_OF_CONDUCT.md).
