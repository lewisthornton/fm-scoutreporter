# Physical Windows acceptance

## Original SR0 review installer

The owner reported the following results for feature head a0e72d5b6426d38755803b665e1235d14a63cf8b (11 passes, one not applicable). These are owner-reported, rather than independently witnessed. Installer-file hashes, save-file hashes, FM build details and machine logs were not supplied.

Use a disposable Windows account or VM with an official installation and synthetic official data. Use a disposable FM career, record the game build and pause it with autosave off. Preserve the original installer, build the custom installer on the review SHA, record its SHA-256, Windows version and account. Start with both apps closed. Only use test-account paths. Record pass/fail and evidence for each row.

| # | Action | Expected evidence | Owner result |
| --- | --- | --- | --- |
| 1 | Inventory the installed official product, shortcut targets, profile and a synthetic saved formation/scan before installation. | Official app opens its synthetic data. Record product and executable paths. | Pass |
| 2 | Install Scout-Reporter-Custom-Setup using defaults. | Two separate Installed Apps entries and installation directories. | Pass |
| 3 | Launch both, then start each again. | Independent windows; repeat launches focus the corresponding app. | Pass |
| 4 | Inspect Start/Desktop shortcut targets, Get-StartApps AppIDs and taskbar groups. | Distinct names, EXEs and AppIDs. Custom ID matches com.lewisthornton.scoutreporter.custom. | Pass |
| 5 | Change a setting, load a sample scan and restart Custom. Inspect Open data folder and each app's UI. | Custom state persists beneath its own AppData directory. Official synthetic data remains intact and independent. | Pass |
| 6 | Open Custom's App settings and monitor network/processes during launch. Run the packaged smoke test in its throwaway root. | Disabled status, no install action, no upstream release discovery or installer process; smoke's explicit check/install IPC probe passes. | Pass |
| 7 | Confirm desktop views lack CSV import, consistent with upstream. | ImportPanel hides in desktop builds; the packaged smoke verifies absence on player, squad and staff views. | Not applicable (desktop CSV import) |
| 8 | Save a custom weight profile and formation, select them in Squad/Best XI, then restart. | Names, slots and weight values persist only in Custom. | Pass |
| 9 | Close official (F9 is system-wide), enable Custom's hotkey, open FM Player Search and press F9. | Search result and squad appear in Custom. Compare selected UID/attributes to FM. FM remains paused. | Pass after diagnostic retest |
| 10 | Run Scan save against the same disposable running career. Compare game save file hashes before/after scans while autosave is off. | Whole-save snapshot visible, expected records accessible, hashes unchanged. Scan DB writes confined to custom data. | Pass |
| 11 | Close both, uninstall Custom, then relaunch official. | Official install, shortcuts, settings, formation and scan remain accessible. | Pass |
| 12 | Before uninstall and on final official exit, inspect Task Manager after closing windows. | Each app, its reader and page/database children exit cleanly; F9 becomes available again. | Pass |

CSV import initially failed because the desktop intentionally omits that workflow. No implementation change is needed for SR0. F9 initially failed, then worked after closing the official app, checking the hotkey setting and testing search scanning. Shortcut contention or a failed registration is plausible; the original cause remains unconfirmed.

## Closeout installer targeted retest (pending)

Keep the original evidence above. Record the new review run, feature head and installer-file checksum when available. The closeout changes telemetry, not installer identity, profile paths or scanning. The owner must retest:

| # | Action | Expected result |
| --- | --- | --- |
| 1 | Install the new review installer and launch Custom. | Custom launches and its footer displays the local upstream attribution link. |
| 2 | Open existing Custom settings and stored scans. | Settings and scans remain accessible. |
| 3 | Open Settings > App. | Updates and usage statistics are disabled, with no enabling control. |
| 4 | Close official, open FM Player Search and press F9. | Custom receives and displays the search scan. |
| 5 | Open the official app again. | Official installation and its data remain unaffected. |

All five closeout checks remain unexecuted. Review CI must also pass the enhanced packaged smoke and the separate web/lint/Storybook job.
