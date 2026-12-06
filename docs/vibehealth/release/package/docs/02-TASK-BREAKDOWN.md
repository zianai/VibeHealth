# MVP Release Task Breakdown

Use this order. The tasks are deliberately narrow; do not reopen the full Phase 04–09 roadmap.

## REL-00 — Local baseline and scope freeze
- Inspect `git status`, branch, HEAD, active task records and Phase 05B local implementation.
- Identify current app entry point and which UI screens are truly connected.
- Inventory all production runtime files and referenced assets.
- Record which engines are production-connected versus isolated.
- Protect all active local changes.
- Freeze 0.1.0 scope; defer new feature requests.

**Exit:** baseline audit and exact changed-file plan recorded.

## REL-01 — Runtime security and Electron support
- Upgrade Electron 37.10.3 to current supported stable patch. As of 2026-12-05, target `45.6.1`; recheck the official release schedule at execution time.
- Review Electron 45 breaking changes, especially sandboxed preload behavior and Windows tray/window/sleep behavior.
- Preserve `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` in all renderers unless a documented exception is unavoidable.
- Review CSP, navigation/new-window restrictions, external URL allowlist and IPC sender validation.
- Run `npm ci`, `npm test`, app selftest where supported, and packaged smoke tests.
- Review `npm audit`; do not run `npm audit fix --force`.

**Exit:** supported Electron stable patch, tests pass, security exceptions documented.

## REL-02 — Windows installer
- Add pinned `electron-builder` v26 stable as a devDependency (26.18.1 was current stable observed 2026-12-05; recheck before pinning).
- Configure NSIS x64 installer only.
- Set stable `appId` once; candidate `io.github.zianai.vibehealth` must be checked before adoption.
- Set `productName: VibeHealth`, executable metadata, version and Windows `.ico`.
- Use assisted NSIS installer (`oneClick: false`), per-user default, allow install directory selection, Start Menu shortcut and optional desktop shortcut.
- Do not implement custom NSIS scripts unless needed.
- Preserve `%APPDATA%` / Electron `userData` on uninstall.
- Verify packaged app contains all runtime-referenced files: `electron/`, `src/`, poses, fonts, icon, any required assets.
- Exclude tests/dev-only docs from the shipped app only after runtime dependency inventory.
- Add `npm run package:win` with `--win nsis --x64 --publish never`.

**Exit:** local Windows x64 installer builds and launches.

## REL-03 — Runtime / data / UX release hardening
- Verify first launch, single-instance behavior, tray menu, pet show/hide, right-click panel, settings, reminders, quiet and quit.
- Verify `openAtLogin` if included in MVP; if unreliable after packaging, disable the option rather than ship a broken toggle.
- Test legacy `护眼精灵` state migration to VibeHealth.
- Ensure corrupted/partial state does not overwrite the original backup.
- Ensure restart does not resurrect stale prompts.
- Ensure app uninstaller preserves user data.
- Verify no unapproved medical numbers or fake health history are shown.
- Add concise About / version / privacy / limitation text if absent.

**Exit:** real installed app behaves as the product README describes.

## REL-04 — CI and GitHub draft release
- Add Windows CI workflow on PR and push to main: `npm ci`, `npm test`, `npm run package:win`, upload installer artifact.
- Add manual `workflow_dispatch` release workflow.
- Require an existing tag whose version matches `package.json`.
- Build from the tag on `windows-latest`.
- Calculate SHA256 for the installer.
- Create a GitHub draft pre-release using `GITHUB_TOKEN` with only `contents: write`.
- Do not auto-publish the release.
- Do not put certificates, tokens or passwords in repository files.

**Exit:** draft Release exists with installer and SHA256 asset.

## REL-05 — Real Windows QA and owner sign-off
- Test Windows 10 22H2 x64 and Windows 11 x64.
- Test clean install, launch, tray, reminder, restart, upgrade/migration, uninstall/reinstall.
- Test 100/125/150/200% display scaling and multi-monitor placement.
- Test lock/sleep/wake, hide/show, mouse passthrough, screen edge placement.
- Record OS build, app version, Electron version, installer SHA256 and test results.
- Confirm license/asset provenance and release note.
- Owner manually publishes the GitHub pre-release.

**Exit:** release checklist signed by product owner.

## What not to do
- No full Companion Agent.
- No real LLM / API key.
- No auto-update.
- No cloud or telemetry.
- No camera or wearable.
- No broad rewrite of scheduler or engine architecture.
- No cross-platform packaging.
