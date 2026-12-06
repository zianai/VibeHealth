# VibeHealth 0.1.0 — Release Plan

## 1. Product scope freeze

### Included in 0.1.0
- Quiet Atelier desktop shell and existing desktop pet.
- Existing working reminder behavior: eye break, optional movement, optional hydration, bedtime reminder.
- Tray menu, right-click panel, hide/show, quiet behavior and quit.
- Today / Settings / Quick Panel only to the extent actually implemented and connected in the current local workspace.
- Local settings persistence and legacy `state.json` migration.
- Windows x64 installer.
- Public GitHub Release with release notes and checksum.
- No account, cloud sync, telemetry or remote model call.

### Explicitly excluded
- Full Companion Agent / LLM chat.
- Long-term behavioral memory or adaptive behavior profiling.
- Real Coding Agent integrations.
- Camera, gaze, posture or face analysis.
- Wearable and smart-cup integrations.
- Auto-update.
- MSI, Microsoft Store, ARM64 and macOS.
- Any health score, streak, leaderboard or guilt-based gamification.

### Engine status honesty
- Do not claim Health / Context / Companion are integrated merely because their source folders exist.
- Existing Legacy Scheduler remains the MVP runtime if it is still the tested production path.
- Health Engine clinical review remains pending unless a real independent review artifact exists.
- No `prototype` mode in production.
- No unreviewed medical numbers or efficacy claims in the user-facing app.
- Personal reminder settings must be described as configurable reminders, not individualized medical advice.

## 2. Target matrix

| Dimension | 0.1.0 target |
|---|---|
| OS | Windows 10 22H2 compatibility + Windows 11 |
| Architecture | x64 only |
| Electron | Upgrade to current supported stable patch before release; 45.6.1 was current on 2026-12-05 |
| Package | NSIS installer `.exe` |
| Install mode | Per-user by default; no admin elevation required for ordinary install |
| Release | GitHub public pre-release / Beta |
| Update | Manual download and install |
| Code signing | Recommended; optional for first Beta if unsigned warning is disclosed |
| Data | Local only; preserve user data on uninstall |

Windows 10 compatibility is not the same as Windows 10 security support. Standard Windows 10 Home/Pro support ended 2025-10-14. Recommend Windows 11; disclose that Windows 10 users need a still-supported LTSC/ESU environment for OS security updates.

## 3. Release architecture

1. Local developer workflow: `npm ci` → `npm test` → `npm run package:win`.
2. GitHub Actions CI on PR/push: test and build Windows x64 artifact.
3. Manual release workflow: checkout an existing `v0.1.0` tag, repeat tests/build, calculate SHA256, create a GitHub draft pre-release.
4. Human owner checks license/asset provenance, real Windows QA and draft assets, then manually publishes the release.

Do not add electron-updater or an auto-update service in 0.1.0.

## 4. Suggested artifacts

Primary:
- `VibeHealth-Setup-0.1.0-x64.exe`

Companion:
- `SHA256SUMS.txt`
- `RELEASE-NOTES.md`

No portable build in 0.1.0. It adds a second data-path/support model and is not required for a quick public release.

## 5. Version and tag

- `package.json.version`: `0.1.0`
- Git tag: `v0.1.0`
- GitHub Release title: `VibeHealth 0.1.0 — Windows Beta`
- GitHub Release flag: pre-release
- Release workflow creates a draft only; owner publishes manually.

## 6. Go / No-Go

GO only if:
- Electron is on a supported stable line and security review has no unresolved critical/high blocker.
- Existing test suites pass.
- Installer builds reproducibly on Windows CI.
- Clean install and upgrade/migration smoke tests pass on real Windows.
- User settings survive restart and uninstall/reinstall.
- Tray, reminders, quiet/hide and quit behave correctly.
- License/asset provenance decision is recorded.
- Release notes accurately state limitations and signing status.

NO-GO if:
- Legacy user data can be lost.
- Installer or app fails on target Windows.
- The app displays fabricated health metrics or unreviewed medical claims.
- A critical/high security issue remains unexplained.
- Installer is not from the expected repository/tag or checksum is missing.
