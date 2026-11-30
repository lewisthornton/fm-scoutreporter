# SR0 closeout verification

The original implementation commit a0e72d5b6426d38755803b665e1235d14a63cf8b (tree 146db2c1642087064b30ed53b61c609aa538c3b9) remains the parent of this incremental change. PR #2 was open and unmerged, with both remote feature and master matching their expected heads when closeout began.

## Independent audit

The supplied independent audit found no critical or high-severity defects in the original 36-file changeset.

| Reference | Severity | Finding | Disposition |
| --- | --- | --- | --- |
| SR0-A01 | Medium | Inherited upstream telemetry and external script dependency | Addressed; hosted packaged smoke and owner-reported retest passed. |
| SR0-A02 | Medium | No project-wide licence identified | Open. Verify distribution permissions before public installer distribution; preserve existing licensing and credits. |
| SR0-A03 | Low | Silent F9 registration failure | Future enhancement. Owner's retest passed; original cause remains unknown. |
| SR0-A04 | Low | Incorrect desktop CSV acceptance criterion | Corrected; upstream deliberately hides ImportPanel on desktop. |
| SR0-A05 | Low | String-based release safeguard tests | Future release-channel enhancement. |

Future backlog: desktop CSV imports, explicit data source management, F9 registration failure feedback, configurable scanning shortcut, stronger structured release workflow validation. None is implemented here.

## Telemetry boundaries

- Desktop settings keep the legacy usageStats field for compatibility but always normalise it to false, on disk load and IPC updates.
- The shared layout loads Umami scripts, LocaleAnalytics and the remote project-hub custom element/script only on the website. The desktop footer instead links to Sebastian Foder via a regular local-rendered anchor. The shared language event helper returns early for desktop builds. Website helpers and tests remain in place.
- Desktop CSP now allows local scripts/connections, existing inline bootstrap, and development eval/websocket allowances. The two upstream telemetry origins are removed from its script and connection directives. This concerns upstream telemetry and external executable scripts; ordinary links may still open external pages.
- Desktop App settings show a disabled usage statistics explanation in all nine supported languages.
- Packaged smoke seeds a throwaway legacy profile with usageStats true, checks readback, attempts enabling through IPC, verifies the stored preference and observes network requests over CDP across a reload and the existing navigation tests. It also checks document script/resource entries before and after the navigation and verifies the static upstream attribution. Existing scan, update, storage and absence-of-CSV checks remain.

The closeout has no reader, scoring, solver, scan schema, storage path, installer identity or dependency changes.

## Local verification

Debian 13, Linux 6.18.57 x86_64, Node 24.22.3, Bun 1.4.4 and .NET SDK 10.0.404. The pinned Bun and .NET SDK were provisioned outside the repository.

| Command | Result |
| --- | --- |
| bun install --frozen-lockfile | Pass, lockfile unchanged |
| bun run test | 401 pass, zero fail, 19 files |
| bun run lint | Pass |
| bun run build | Pass with NEXT_TURBOPACK_EXPERIMENTAL_USE_SYSTEM_TLS_CERTS=1 |
| bun run build-storybook | Failed at os.networkInterfaces (uv_interface_addresses error 1), matching original baseline |
| bun run reader:test | 43 passed, zero failed or skipped |
| bun run reader:build | Failed with MSB4216/MSB4027 in ILLink task-host creation, matching original baseline |
| node apps/desktop/scripts/build.mjs main | Pass |
| node apps/desktop/scripts/build.mjs web | Pass with system TLS certificate setting |
| node_modules/.bin/tsc --noEmit -p apps/desktop | Pass |
| node --check apps/desktop/scripts/smoke.mjs | Pass |

Both web and desktop page builds compiled and typechecked. A loopback HTTP render probe could not connect in this environment; website runtime analytics behaviour and the revised packaged smoke were not executed here. Review CI supplies the next installed-app evidence. Reader publish and Storybook failures remain recorded as host limitations, with the Windows reader publish independently verified only for the original SR0 head. No personal data was used for the automated checks.

## Final acceptance

Closeout commit `c53d65b04074f52a1019a1ff04f78f9cee70cc36` passed [hosted review CI run 46304031310](https://github.com/lewisthornton/fm-scoutreporter/actions/runs/46304031310). Its Windows installer job (141475203184) and web, lint and Storybook job (141475202885) both succeeded. Verified results: 401 application tests, zero failures; 43 reader tests, zero failed or skipped; web build, lint, Storybook, Windows reader publish, installer packaging and enhanced smoke passed, including telemetry and external executable script isolation. The owner reported five targeted physical Windows checks passed (launch, persistence, privacy, F9 and official application isolation), not independently witnessed; see [Windows acceptance](windows.md). No missing installer or save-file checksums are inferred. PR #2 merged on 29 November 2026 at `2577da7d4814e05f1354b2d9cad2b68f27479a09` (tree `09b663cebcea35c45bdf1af45cef4a94213aeb0a`); Issue #1 is closed. Local host limitations above remain historical evidence. Public distribution permissions remain outside this acceptance.
