# License, Asset Provenance, Privacy and Release Gates

## 1. Repository license decision
The public GitHub repository metadata currently reports no license. Before publishing 0.1.0, the owner must choose one:
- MIT (recommended if the owner intends to allow broad reuse of source code); or
- another explicit open-source license; or
- proprietary / all-rights-reserved terms.

Do not silently add a license on the owner's behalf. If MIT is selected, it applies only to material the owner has rights to license. It does not automatically relicense third-party artwork, fonts or other assets.

## 2. Asset provenance
Create `THIRD-PARTY-NOTICES.md` and inventory:
- desktop pet artwork / pose sheets;
- fonts and font subsets;
- icons and logos;
- sound effects / music if any;
- copied snippets and third-party libraries.

For each asset record origin, creator, license, required attribution, redistribution rights and whether the asset is embedded in the installer. Preserve the existing LXGW WenKai OFL notice. If a critical asset's redistribution rights are unclear, remove it from the public build or block release until clarified.

## 3. Privacy notice
MVP 0.1 should state:
- no account required;
- settings stored locally;
- no analytics or telemetry;
- no cloud sync;
- no code, keyboard content, screenshots, browser history, camera or microphone collection;
- Health / Context modules not connected to runtime unless verified in the actual build;
- users can uninstall the app; uninstall should not silently delete local settings.

Do not claim zero network activity if the app or build has any external requests. Verify actual runtime network behavior before making the statement.

## 4. Health claims
- This is a wellness / configurable reminder utility, not a medical device.
- Do not diagnose, treat or claim prevention of disease.
- Do not show unreviewed values as medically approved recommendations.
- Do not claim that the app detects actual sitting, gaze, hydration or sleep unless a validated data source exists.
- Health registry clinical review status remains pending unless an independent reviewer actually signs the relevant content.

## 5. Signing and SmartScreen
Electron recommends code signing for distributed applications. If the first Beta is unsigned:
- disclose that SmartScreen may show an unknown-publisher warning;
- publish SHA256;
- distribute only from the official GitHub Release;
- do not instruct users to disable Defender or bypass protections.
If a certificate is available, store it only in GitHub Actions secrets and use it in the signing workflow. Never commit certificate files or passwords.

## 6. Release decision record
Before manually publishing the draft, owner must confirm:
- source license choice;
- asset redistribution rights;
- whether the release is unsigned;
- known Windows 10 support caveat;
- exact installer SHA256;
- release notes and limitations.
