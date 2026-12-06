# Windows Packaging Specification

## Tooling decision

Use `electron-builder` v26 stable as a small packaging addition to the existing Electron project rather than migrating the whole project to a new application scaffold. Electron officially recommends Forge, but also documents electron-builder as an established community alternative. This project needs the least disruptive route to a Windows NSIS installer.

Pin exact versions in `package.json` and `package-lock.json`. On 2026-12-05, observed candidates:
- Electron: `45.6.1` (supported stable line)
- electron-builder: `26.18.1` (v26 stable)

Recheck official releases before implementation; do not use electron-builder v27 alpha for this MVP.

## Package target

- `win.target`: `nsis`
- `arch`: `x64`
- one primary installer `.exe`
- no portable / MSI / MSIX / Store target
- no auto-update metadata or `electron-updater`

## Candidate package scripts

```json
{
  "scripts": {
    "package:win": "electron-builder --win nsis --x64 --publish never"
  }
}
```

Preserve all existing test scripts. Add, do not replace, packaging scripts.

## Candidate electron-builder configuration

This is a configuration sketch, not a blind copy. The Coding Agent must verify current icon path, runtime file paths, app ID and installed data path first.

```json
{
  "build": {
    "appId": "io.github.zianai.vibehealth",
    "productName": "VibeHealth",
    "asar": true,
    "directories": {
      "output": "dist"
    },
    "win": {
      "target": [
        {
          "target": "nsis",
          "arch": ["x64"]
        }
      ],
      "icon": "PATH_TO_APPROVED_WINDOWS_ICON.ico",
      "artifactName": "VibeHealth-Setup-${version}-${arch}.${ext}"
    },
    "nsis": {
      "oneClick": false,
      "perMachine": false,
      "allowToChangeInstallationDirectory": true,
      "selectPerMachineByDefault": false,
      "createDesktopShortcut": true,
      "createStartMenuShortcut": true,
      "runAfterFinish": true
    }
  }
}
```

### Configuration notes
- `appId` becomes part of Windows identity / installer upgrade identity. Do not change after first public release.
- Use a real `.ico` generated from an owner-approved existing brand asset. Do not invent a new logo or assume a PNG is a valid Windows installer icon.
- `files` allowlist must be derived from actual runtime references. Include all `electron`, `src`, poses, fonts, local images and assets loaded at runtime. Do not exclude something merely because it looks like a development file.
- `asar` is acceptable only after testing all `loadFile`, `fs` and asset paths from the packaged app.
- Per-user installation should be the default. Avoid requiring administrator rights for ordinary installation.
- Do not enable `deleteAppDataOnUninstall`; this option is documented as one-click-only. More importantly, verify that normal uninstall leaves the app's userData/state intact.
- Keep `package.json.private: true` unless the owner separately decides to publish to npm. GitHub Releases do not require npm publishing.

## App identity / Windows integration
- Choose and freeze one stable app ID.
- Set `app.setAppUserModelId(appId)` before creating windows if required by Windows taskbar/notification integration.
- Ensure tray icon and installer icon are present in packaged builds.
- Verify Start Menu shortcut and uninstall registration.
- Avoid a custom NSIS script for 0.1.0 unless a proven issue requires one.

## Data path and migration
- Determine actual `app.getPath('userData')` and legacy state path from current code.
- Verify existing migration from `护眼精灵` data directory to `VibeHealth`.
- Migration must copy/backup, not destructively move the only copy.
- Installer upgrade must not reset settings.
- Uninstall must not delete user settings by default.
- Test upgrade/reinstall with a non-empty fixture and a real local test profile.

## Signing
- If a valid Windows signing certificate is configured, sign the installer and app executables in CI using secrets.
- Never commit `.pfx`, certificate passwords or signing tokens.
- If unsigned, label the first release as Beta and explicitly disclose that Windows SmartScreen may show an unknown-publisher warning.
- Do not tell users to disable Defender or bypass security controls.

## Build output
Expected:
- `dist/VibeHealth-Setup-0.1.0-x64.exe`
- `dist/win-unpacked/` (CI internal only; do not attach unless needed)
- `dist/SHA256SUMS.txt` (generated after build)

## Official references
- Electron packaging: https://www.electronjs.org/docs/latest/tutorial/tutorial-packaging
- Electron security: https://www.electronjs.org/docs/latest/tutorial/security
- electron-builder Windows targets: https://www.electron.build/v26/docs/targets/
- electron-builder NSIS: https://www.electron.build/v26/docs/nsis/
