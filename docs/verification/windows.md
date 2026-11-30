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

## SR0 closeout installer targeted retest (accepted)

The owner reported all five targeted retests passed on the closeout revision `c53d65b04074f52a1019a1ff04f78f9cee70cc36`. These were owner-reported, not independently witnessed. The closeout changes telemetry, not installer identity, profile paths or scanning. Installer-file checksums and machine evidence were not supplied.

| # | Action | Expected result | Owner result |
| --- | --- | --- | --- |
| 1 | Install the new review installer and launch Custom. | Custom launches and its footer displays the local upstream attribution link. | Pass |
| 2 | Open existing Custom settings and stored scans. | Settings and scans remain accessible. | Pass |
| 3 | Open Settings > App. | Updates and usage statistics are disabled, with no enabling control. | Pass |
| 4 | Close official, open FM Player Search and press F9. | Custom receives and displays the search scan. | Pass |
| 5 | Open the official app again. | Official installation and its data remain unaffected. | Pass |

Both review CI jobs passed ([run 46304031310](https://github.com/lewisthornton/fm-scoutreporter/actions/runs/46304031310)), including enhanced packaged smoke and the separate web/lint/Storybook job. PR #2 was merged on 29 November 2026 at `2577da7d4814e05f1354b2d9cad2b68f27479a09` (tree `09b663cebcea35c45bdf1af45cef4a94213aeb0a`); Issue #1 is closed. See [SR0 closeout evidence](sr0-closeout.md). Earlier failures remain documented above.

## SR1 review installer targeted acceptance (pending)

This is an unexecuted checklist, not a record of results. Record the SR1 review commit SHA, installer SHA-256, Windows version, FM game build, test-account paths, date and evidence beside each result. Use a disposable Windows account or VM and synthetic sample data or a disposable FM career. Preserve a backup of the existing Custom profile with both applications closed. Do not copy or modify the official app's live profile; use pre-inventoried disposable official data for isolation checks. Keep FM paused with autosave off while scanning and compare save file hashes before and after both scan modes. Close official before using F9 to avoid competing registrations.

Run the packaged smoke with FM closed (`bun run desktop:smoke`) on the SR1 **audit closeout** review build; the smoke has its own temporary profile and does not replace the installation and process-restart checks below. Original SR1 CI passed, but the owner has intentionally deferred physical acceptance until closeout CI passes. Do not treat a passed synthetic smoke as evidence of live FM behaviour. The added corrupted-record smoke uses disposable synthetic storage; do not deliberately corrupt a real user profile.

For the closeout, additionally verify that an intentionally unassociated clean sample still supports recommendations, and that a valid associated sample still restores its saved exclusion. The closeout automated tests cover malformed records, duplicate/missing/conflicting identities, pausing, and preserved raw browsing; no manual database modification is required.

| # | Action | Expected result/evidence | Result |
| --- | --- | --- | --- |
| 1 | Install the SR1 review artifact over the existing SR0 Custom installation using its defaults. | Custom launches under its existing name, app ID, install and profile paths. Official remains separate. | Pending |
| 2 | Open existing settings, stored scans, saved weights and formations. | Names, values and slots remain available and usable; no profile reset or unexpected association. | Pending |
| 3 | Create a synthetic career A, rename it, and select it in the Career bar. | Career retains its identity; renamed display name appears consistently. | Pending |
| 4 | Load the sample or a disposable scan and explicitly associate it with A. | Prior to confirmation, scan is unassociated and persistent player editing is unavailable. Confirm association and verify the displayed career. | Pending |
| 5 | Open a suitable D (RL) player from Squad, the side panel and full profile. Exclude DR with keyboard controls, leaving DL unchecked. | Save status and active exclusion are visible; focus and labels are usable; raw FM positions and unrestricted scores are unchanged. | Pending |
| 6 | Compare Squad and Best XI before and after the exclusion. Include depth, second XI, alternatives, best eligible fit and recruitment upgrades, plus Best XI potential/budget modes if available. | Player is never automatically assigned DR; DL remains eligible. No slot is filled by relaxing a rule. Observed FM team sheet remains unchanged. | Pending |
| 7 | Close Custom fully, relaunch it, and reopen the associated player. | Career selection, association, DR restriction and resulting recommendations are restored. | Pending |
| 8 | Open FM Player Search in the disposable running career and press F9. | A new scan is stored and initially unassociated. Cancelling/continuing without career leaves it usable and unrestricted; then explicitly associate it with A. | Pending |
| 9 | Find the same UID in the later scan. | DR exclusion is restored under A, irrespective of the date or changed displayed player details. | Pending |
| 10 | Create/select career B; verify the already-associated scan still belongs to A. Load another disposable/sample scan with the same UID and associate it with B. Reopen A's older stored scan. | Rule never leaks into B. Reopening A restores its association and rule. | Pending |
| 11 | Remove DR, add both DL and DR, then clear all exclusions for that player in A. | Individual reversal restores eligibility; excluding both removes both; clear-all restores baseline eligibility and scores without changing other players' restrictions. | Pending |
| 12 | Use Scan save on the same disposable running FM career; explicitly associate that record, then restart and reopen it. Verify Settings > App, official data, process shutdown and save-file hashes. | Full-save path respects the same rules; FM memory/save remains read-only; Custom updates/usage statistics disabled and official install, data and shortcuts remain isolated. Both processes exit cleanly. | Pending |
