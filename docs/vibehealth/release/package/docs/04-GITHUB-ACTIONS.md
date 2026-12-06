# GitHub Actions and Public Release

## Workflow split

### 1. Windows CI
Trigger:
- `pull_request`
- push to `main`
- manual `workflow_dispatch`

Permissions:
- `contents: read`

Steps:
1. checkout
2. setup Node 24 with npm cache
3. `npm ci`
4. `npm test`
5. `npm run package:win`
6. upload only `dist/VibeHealth-Setup-*.exe` as an artifact

This workflow validates and stores an artifact. It does not publish a Release.

### 2. Draft release workflow
Trigger:
- manual `workflow_dispatch` with an existing tag input, e.g. `v0.1.0`

Permissions:
- `contents: write` only for the release job

Steps:
1. checkout the requested tag, not a floating branch
2. verify tag equals `v${package.json.version}`
3. run `npm ci`, `npm test`, `npm run package:win`
4. locate exactly one expected NSIS x64 installer
5. calculate SHA256 and write `SHA256SUMS.txt`
6. use `GITHUB_TOKEN` / `GH_TOKEN` to create a GitHub **draft pre-release**
7. attach installer and checksum
8. do not publish automatically

The owner reviews the draft, checks the release asset, license/asset rights, Windows QA and notes, then manually publishes.

## Workflow security
- Use `permissions: contents: read` for normal CI.
- Only the release workflow gets `contents: write`.
- Never use a personal access token if repository-scoped `GITHUB_TOKEN` is sufficient.
- Never echo tokens or signing secrets.
- Use tag-based checkout and verify version/tag equality.
- Do not run release publishing from pull requests.
- Keep third-party GitHub Actions to a minimum; pin action versions and consider full commit SHA pinning during security hardening.

## Release notes
Include:
- version and tag
- Windows compatibility and x64 architecture
- installer filename
- SHA256
- install/update/uninstall instructions
- no auto-update in 0.1.0
- no telemetry / local data handling
- unsigned status / SmartScreen warning if applicable
- known limitations (clinical review pending, Context/Agent not fully connected, no medical diagnosis)

## Official references
- GitHub Releases: https://docs.github.com/en/repositories/releasing-projects-on-github
- Managing Releases: https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository
- GITHUB_TOKEN: https://docs.github.com/en/actions/concepts/security/github_token
