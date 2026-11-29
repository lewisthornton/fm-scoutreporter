# Developing the fork

Use Bun from the root packageManager pin (1.4.4), Node 22 as in Windows CI and .NET 10 for the reader. From a clean checkout run:

```sh
bun install --frozen-lockfile
bun run test
bun run lint
bun run build
bun run build-storybook
bun run reader:test
bun run reader:build
```

On Windows run `bun run desktop:dist` then `bun run desktop:smoke` using a disposable Windows account with FM closed for the sample-data path. The PR workflow packages with publication disabled. Record the revision and results. See [baseline evidence](verification/sr0-baseline.md) and [physical acceptance](verification/windows.md).

## Desktop boundaries

| Resource | Fork configuration |
| --- | --- |
| Windows identity | Product, window, executable and shortcut use Scout Reporter Custom. Builder appId and runtime AppUserModelID use com.lewisthornton.scoutreporter.custom. NSIS derives its installation registration from appId and assisted-install directory from productFilename. Directory selection is disabled to avoid choosing the official directory during ordinary installation. |
| Uninstaller | Builder's NSIS uninstaller can delete APP_PACKAGE_NAME as well as APP_FILENAME when data removal is requested. Only the desktop workspace name changes to @scoutreporter/desktop-custom. The lockfile records this rename. Builder also derives its updater-cache name from the sanitised package name. |
| User files | Electron sets userData and sessionData before taking the single-instance lock or creating a window. Both point to Scout Reporter Custom beneath appData, or beneath the disposable root passed by the smoke test. settings.json, scans/latest, snapshot SQLite, Chromium cache, IndexedDB and localStorage are isolated under that root. The internal origin and existing import keys can be reused. |
| Updates | No startup timer, update download or installer launch is wired into main. Manual IPC check/install calls return inactive state and the settings panel explains the disabled channel. The fork does not clean the official update staging directory. The web download view redirects in desktop builds. Upstream web release metadata and SHA-256 helper tests remain available. |
| Publication | Upstream production workflows have been removed from the active workflow directory. Windows review CI has read-only contents permission. Builder publishing is disabled. A future channel needs separate review, fork-owned release locations, checksum tests and Windows update acceptance. |

## Optional future migration design

SR0 starts with a clean profile. A later, explicitly approved import should run only when the user chooses a source, selects categories and confirms a preview. Close both apps. Ask the user to make an offline backup/export and work from a copy. Back up the custom destination separately. Read settings from a validated allowlist excluding update preferences. Export saved formations and custom weights through their versioned representations from a copy of the renderer profile. Copy closed, consistent scan databases and associated metadata, including any required SQLite journals; validate integrity, schema, counts and identifiers before import. Stage and validate in a new custom profile. Resolve conflicts explicitly, record what was imported, then switch profiles with both apps closed. Recovery restores the previous custom profile. Never write to the official source or merge two live Chromium profile directories.
