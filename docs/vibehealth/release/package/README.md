# VibeHealth MVP 0.1.0 — Windows Public Release Task Pack

**Target:** Windows 10/11 x64  
**Distribution:** Public GitHub Release  
**Release type:** `v0.1.0` public Beta / pre-release  
**Status:** Task specification and workflow templates; not an implementation report.

## Release principle

Ship a small, dependable desktop companion. Do not wait for the full AI Agent roadmap.

MVP runtime remains the existing production-proven desktop scheduler unless the local workspace proves a blocking defect. Health and Context engines remain isolated/tested where not yet safely integrated. Do not use prototype medical mode in production and do not claim clinical review.

## Repository facts checked from public main on 2026-12-05

- Repository: `zianai/VibeHealth`
- Public HEAD observed: `51e3d35afd413d9fc8e2048f8820041d7bd6f66b`
- `package.json` version: `0.1.0`
- `package.json` currently has `private: true`; keep it unless there is a separate npm-publishing decision. GitHub Releases do not require npm publishing.
- Public `package.json` currently pins Electron `37.10.3`, and has no Windows packaging script.
- Public `npm test` combines legacy, Health and Context suites.
- The user is working with another Coding Agent; the local working tree may be ahead of public `main`. Always use the local working tree as source of truth.

## Critical release blockers

1. **Electron runtime:** Electron 37 reached EOL on 2026-01-15. Official stable release observed on 2026-12-05 is Electron 45.6.1. Upgrade and regression-test before public release.
2. **Windows package:** produce one NSIS x64 installer.
3. **Real Windows QA:** install, launch, tray, reminders, settings persistence, migration, upgrade and uninstall.
4. **Security and dependency review:** Electron security checklist and dependency audit.
5. **License and asset provenance:** repository metadata currently reports no license. The owner must choose a code license or explicitly state all-rights-reserved terms; audit all images/fonts/third-party assets separately.
6. **Public release draft:** attach installer and SHA256; create a draft/pre-release, not auto-publish it from CI.

## Files

- `docs/01-RELEASE-PLAN.md`
- `docs/02-TASK-BREAKDOWN.md`
- `docs/03-WINDOWS-PACKAGING.md`
- `docs/04-GITHUB-ACTIONS.md`
- `docs/05-WINDOWS-QA.md`
- `docs/06-LEGAL-PRIVACY-AND-RELEASE-GATES.md`
- `docs/07-RELEASE-NOTES-TEMPLATE.md`
- `docs/08-CODEX-PROMPT.md`
- `.github/workflows/windows-ci.yml`
- `.github/workflows/draft-release.yml`

## Important

The workflow files are templates. The Coding Agent must inspect the current local project and adjust artifact paths, scripts and asset paths before copying them into the repository. Do not overwrite active local work or publish a release without the owner’s final approval.
