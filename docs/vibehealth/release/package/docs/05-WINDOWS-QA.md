# Windows 10/11 Release QA Matrix

All checks begin as `NOT_RUN`. PASS requires evidence: OS build, app version, installer SHA256, test case, result and screenshot/log where appropriate.

## Supported test scope
- Windows 10 22H2 x64 compatibility test.
- Windows 11 x64 compatibility test (record exact release/build).
- x64 only in 0.1.0.
- Windows 10 standard editions are past end-of-support; recommend Windows 11 and disclose OS security status.

## A. Installation
| ID | Test | Expected |
|---|---|---|
| WIN01 | Fresh per-user install | completes without admin prompt |
| WIN02 | Install path selection | installer allows user-selected path |
| WIN03 | Start Menu shortcut | opens VibeHealth |
| WIN04 | Desktop shortcut | opens VibeHealth if selected |
| WIN05 | App icon / publisher metadata | correct icon and product name |
| WIN06 | Installer rerun | predictable upgrade/repair behavior |
| WIN07 | Low disk / interrupted install | no corrupt partial app state |

## B. Runtime
| ID | Test | Expected |
|---|---|---|
| WIN08 | First launch | app starts and pet appears as designed |
| WIN09 | Single-instance behavior | second launch focuses/restores existing instance or documented behavior |
| WIN10 | Tray left click | restores pet |
| WIN11 | Tray right click | menu works |
| WIN12 | Right-click pet panel | panel opens in correct position |
| WIN13 | Transparent window / mouse passthrough | visible pixels interactive, blank area passes through |
| WIN14 | Hide / show | behavior matches legacy semantics |
| WIN15 | Quiet mode | preserves existing pause semantics |
| WIN16 | Quit | exits cleanly from tray |
| WIN17 | Reminder actions | start/postpone/skip/dismiss work |
| WIN18 | Settings changes | survive restart |
| WIN19 | Open at login (if included) | works after packaged install; otherwise feature disabled |
| WIN20 | Sleep / resume / lock / unlock | no stale or fabricated time accumulation |

## C. Data and upgrade
| ID | Test | Expected |
|---|---|---|
| WIN21 | Legacy `护眼精灵` state fixture | copied/migrated without deleting original |
| WIN22 | Existing user settings | reminder intervals and enabled flags preserved |
| WIN23 | Corrupt/partial state | recover safely; preserve backup |
| WIN24 | Upgrade install over previous build | settings and window position preserved |
| WIN25 | Uninstall | app removed; user data preserved |
| WIN26 | Reinstall | previous user data can be recovered if expected |
| WIN27 | Two Windows users | data remains per-user and isolated |

## D. Display / shell
| ID | Test | Expected |
|---|---|---|
| WIN28 | 100% DPI | no clipping |
| WIN29 | 125% DPI | no clipping |
| WIN30 | 150% DPI | no clipping |
| WIN31 | 200% DPI | no clipping |
| WIN32 | Two monitors, same DPI | windows placed correctly |
| WIN33 | Two monitors, different DPI | no off-screen panel / broken coordinates |
| WIN34 | Taskbar at different screen edges | pet and panel remain accessible |
| WIN35 | Screen resolution change | bounds recover safely |

## E. Security / privacy / release
| ID | Test | Expected |
|---|---|---|
| WIN36 | `npm audit` | no unexplained critical/high vulnerability |
| WIN37 | Electron renderer config | contextIsolation, nodeIntegration and sandbox reviewed |
| WIN38 | IPC sender validation | untrusted renderer cannot invoke privileged handlers |
| WIN39 | Remote navigation / external URLs | allowlisted only |
| WIN40 | Network observation | no telemetry/cloud requests in MVP |
| WIN41 | Release checksum | SHA256 matches downloaded installer |
| WIN42 | Draft release | tag/version/asset/notes all match |

## Evidence record template
- OS edition/version/build:
- CPU architecture:
- App version:
- Electron version:
- Installer filename:
- Installer SHA256:
- Test IDs:
- PASS / FAIL / BLOCKED / NOT_RUN:
- Evidence paths:
- Known issues:
