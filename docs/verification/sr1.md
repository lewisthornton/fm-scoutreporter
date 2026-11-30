# SR1 local verification

Repository: `lewisthornton/fm-scoutreporter`, feature branch `scout/sr1-position-restrictions`. The clean master baseline was `2577da7d4814e05f1354b2d9cad2b68f27479a09` (tree `09b663cebcea35c45bdf1af45cef4a94213aeb0a`), matching Issue #3. No upstream revision was integrated. Both existing read-only CI jobs and all SR0 desktop isolation assertions are retained. No remote write or actual FM save operation was performed.

## Environment and verification

Linux, Node 24.22.3, Bun 1.4.4 and .NET SDK 10.0.404. The pinned Bun and .NET SDK were installed outside the checkout. The clean baseline ran 401 application tests without failures. Its web build initially failed to fetch Google fonts and Storybook failed at interface enumeration. Reader commands initially failed because the SDK was absent; the feature tree's reader source and project files are unchanged.

| Command | SR1 local result |
| --- | --- |
| `bun install --frozen-lockfile` | Pass; the lockfile is unchanged. |
| `bun run test` | 432 pass, 0 fail, 23 files, including 401 existing tests. |
| `bun run lint` | Pass, including the project's punctuation check. |
| `NEXT_TURBOPACK_EXPERIMENTAL_USE_SYSTEM_TLS_CERTS=1 bun run build` | Pass; the system TLS opt-in allows fetching Google Fonts. |
| `bun run build-storybook` | Failed before bundling at `os.networkInterfaces()` (`uv_interface_addresses`, errno 1), matching the SR0 host limitation. |
| `bun run reader:test` | 43 passed, 0 failed, 0 skipped. |
| `bun run reader:build` | Failed in ILLink at `ComputeManagedAssemblies` (MSB4216/MSB4027: MSBuild task-host creation/connection), matching SR0's Linux publish limitation. No reader changes or weakened trim settings. |
| `node_modules/.bin/tsc --noEmit -p apps/desktop` | Pass. |
| `node apps/desktop/scripts/build.mjs main` | Pass: main, preload and DB process bundles. |
| `NEXT_TURBOPACK_EXPERIMENTAL_USE_SYSTEM_TLS_CERTS=1 node apps/desktop/scripts/build.mjs web` | Pass: desktop-target standalone web build. |
| `node --check apps/desktop/scripts/smoke.mjs` | Pass; the packaged executable smoke is not executed locally. |

The plain web command's initial baseline TLS failure is recorded above, not claimed resolved without the opt-in. The existing workflows were not modified. Hosted CI subsequently passed on the original implementation; see below. [Physical Windows acceptance](windows.md#sr1-review-installer-targeted-acceptance-pending) remains pending the audit closeout revision.

## Synthetic tests and workflow evidence

- The shared pure candidate builders feed the existing Squad, Best XI and cost-range algorithms. Tests cover side-specific eligibility and reversal, score/grade/attribute invariance, both elevens, depth and alternatives, no-fit/weakness findings, recruitment threshold changes and vacancies, observed team-sheet scores, repeated DC slots, distinct players, constrained and unconstrained budgets, potential mode, and legacy player-wide exclusions. Empty restrictions preserve candidate and result parity.
- IndexedDB tests cover career creation, rename and selection, immutable associations, exact positive UID strings, dormant restrictions across associated later captures, same UID in a separate career, record version validation, failed operations, transactional clear-all, concurrent per-position writes, and notifications after commit across views/tabs. CSV tests cover recognised headers in all eight non-English export locales, duplicate headers/UIDs, legacy column order, malformed scan source, CSV fallback migration and non-reused capture IDs. A desktop snapshot regression test deletes a capture and verifies a new scan at the same timestamp has a different ID.
- A disposable Chromium 158 browser profile against the actual production website exercised CSV imports, explicit association, keyboard DR exclusion with DL preserved, focus, reload, new imports, career isolation, cancellation, mixed-cohort comparison suppression, source-specific side panel and focus restoration, clear-all propagated to another tab, and actual Best XI slot infeasibility when the only eligible DR was excluded. An unreadable future-version career database paused recommendations and editing while player data remained visible; a separate browser profile without IndexedDB retained a CSV through localStorage fallback. External website requests were blocked for this local probe. Only repository synthetic fixtures and a constructed eleven-player CSV were used.
- The Windows packaged smoke now checks a synthetic D (RL) player, actual squad depth before/after, Best XI, side panel and focus restoration, a full process restart, explicit association of subsequent captures, cancellation, same UID in another career, old scan re-open and reversal. Existing SR0 checks remain in place. Syntax was verified; packaged execution is a hosted Windows gate, not a claimed pass.

## Independent review disposition

A fresh-context review identified fallback import persistence, malformed stored source identity, Growth report provenance, cold career-store read failure and desktop active-scan restoration risks. The fix pass uses a string CSV envelope, validates recognised scan source and snapshot ID, binds growth links to the actual comparison provenance (no links on timestamp ties), pauses recommendations on unreadable career storage and reconciles restored scan imports against the remembered capture. Source-specific full-page editor keys reset feedback when dataset identity changes. The smoke now seeds English explicitly and checks actual depth/selection in addition to visible exclusions. The targeted regressions and browser probes above verify these paths where supported locally.

Physical Windows testing is still required for live F9/full-save association, installation over the accepted Custom build, real process restart, and confirmation that FM and the official installation remain unaffected. No SR2 behaviour, scoring weights, acquisition-cost policy, combined pool or reader changes are included.

## Original SR1 hosted CI

[Run 46334440907](https://github.com/lewisthornton/fm-scoutreporter/actions/runs/46334440907) passed for feature head `0b30a47918fa632ed9d3915e7b97bc705c4cbcb8`, temporary merge commit `56f0fe2fa8169e311b1c9fe50a0b6a34368552e2`. The web, lint and Storybook job (141571413247) and Windows installer job (141571413476) both succeeded; job metadata and artifact digest were rechecked for the audit closeout. Verified results: frozen dependency install; 432 application tests (zero failed); 43 reader tests (zero failed or skipped); lint, production web build, Storybook, Windows reader publish, desktop compilation, installer packaging, extended packaged smoke and artifact upload passed.

Installer artifact [15338584860](https://github.com/lewisthornton/fm-scoutreporter/actions/runs/46334440907/artifacts/15338584860), archive SHA-256 `437322d1a1c9697c93e65e7dc0ed31c0582528cb6454828e9b0307d2388309c5`. This is the archive digest, not the installer-file checksum.

The synthetic packaged smoke demonstrated explicit career association, DR exclusion retaining DL, actual depth changes, Best XI eligibility, keyboard editing and side-panel focus restoration, full process restart, fresh-scan non-inheritance, association of subsequent scans, same-UID career isolation, reopening older scans, reversal and continued SR0 update/telemetry isolation. It did not exercise a live FM career. The subsequent independent audit found two medium issues requiring correction before merge; see [SR1 audit closeout](sr1-closeout.md).
