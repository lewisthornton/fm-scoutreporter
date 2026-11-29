# Physical Windows acceptance (pending)

Use a disposable Windows account or VM with an official installation and synthetic official data. Use a disposable FM career, record the game build and pause it with autosave off. Preserve the original installer, build the custom installer on the review SHA, record its SHA-256, Windows version and account. Start with both apps closed. Only use test-account paths. Record pass/fail and evidence for each row.

| # | Action | Expected evidence |
| --- | --- | --- |
| 1 | Inventory the installed official product, shortcut targets, profile and a synthetic saved formation/scan before installation. | Official app opens its synthetic data. Record product and executable paths. |
| 2 | Install Scout-Reporter-Custom-Setup using defaults. | Two separate Installed Apps entries and installation directories. |
| 3 | Launch both, then start each again. | Independent windows; repeat launches focus the corresponding app. |
| 4 | Inspect Start/Desktop shortcut targets, Get-StartApps AppIDs and taskbar groups. | Distinct names, EXEs and AppIDs. Custom ID matches com.lewisthornton.scoutreporter.custom. |
| 5 | Change a setting, load a sample scan and restart Custom. Inspect Open data folder and each app's UI. | Custom state persists beneath its own AppData directory. Official synthetic data remains intact and independent. |
| 6 | Open Custom's App settings and monitor network/processes during launch. Run the packaged smoke test in its throwaway root. | Disabled status, no install action, no upstream release discovery or installer process; smoke's explicit check/install IPC probe passes. |
| 7 | Import fixture attribute and squad CSVs into their respective views. | Both lists populate and survive restart. |
| 8 | Save a custom weight profile and formation, select them in Squad/Best XI, then restart. | Names, slots and weight values persist only in Custom. |
| 9 | Close official (F9 is system-wide), enable Custom's hotkey, open FM Player Search and press F9. | Search result and squad appear in Custom. Compare selected UID/attributes to FM. FM remains paused. |
| 10 | Run Scan save against the same disposable running career. Compare game save file hashes before/after scans while autosave is off. | Whole-save snapshot visible, expected records accessible, hashes unchanged. Scan DB writes confined to custom data. |
| 11 | Close both, uninstall Custom, then relaunch official. | Official install, shortcuts, settings, formation and scan remain accessible. |
| 12 | Before uninstall and on final official exit, inspect Task Manager after closing windows. | Each app, its reader and page/database children exit cleanly; F9 becomes available again. |

Attach results to the review commit. Report F9 contention separately if both apps try to own the single Windows global shortcut.
