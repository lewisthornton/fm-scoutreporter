# SR0 verification record

Fork master and the expected baseline matched at 8f96178ca6a3d965552e9b39ee358d817263ed98. The root package is 1.29.2 and the desktop package is 0.1.0. Tests ran against an untouched detached baseline and the feature checkout on Debian 13, Linux 6.18.57 x86_64. Node 24.22.3, npm 11.19.1, Bun 1.4.4 (38afee6c8), .NET SDK 10.0.404. Windows CI pins Node 22 and .NET 10.0.x.

Bun and .NET were initially missing. All seven requested commands initially stopped at missing Bun. Installed the pinned Bun and .NET SDK outside the checkout and retried. No dependency versions were upgraded.

| Command | Baseline | SR0 |
| --- | --- | --- |
| bun install --frozen-lockfile | Pass | Pass |
| bun run test | 398 pass, 0 fail, 18 files | 401 pass, 0 fail, 19 files |
| bun run lint | Pass | Pass |
| bun run build | Initial font TLS failure; passed with system CA opt-in | Same initial failure and successful retry |
| bun run build-storybook | Failed before bundling | Same failure |
| bun run reader:test | 43 passed, 0 failed/skipped | 43 passed, 0 failed/skipped |
| bun run reader:build | Failed at publish trimming | Same failure |
| node apps/desktop/scripts/build.mjs main | Pass (main, preload, DB process) | Pass |
| node apps/desktop/scripts/build.mjs web | Pass with system CA opt-in | Pass with system CA opt-in |
| node_modules/.bin/tsc --noEmit -p apps/desktop | Pass | Pass |

The web build fetched Sofia Sans with `NEXT_TURBOPACK_EXPERIMENTAL_USE_SYSTEM_TLS_CERTS=1`. Storybook's core server calls os.networkInterfaces() at module import; Node reported uv_interface_addresses error 1. A baseline retry under Bun also failed at getifaddrs. Node 22.23.5 reproduced the same networkInterfaces error in isolation. Rerun on a host permitting interface enumeration. Reader tests run on Linux; publishing the trimmed Windows EXE separately failed with MSB4216/MSB4027 when ILLink could not start/connect to its MSBuild task host. Explicit DOTNET_ROOT reproduced the failure in both trees. No workaround changed the reader project or trimmed build settings.

The new tests cover fork package/installer identity, profile derivation and review workflow publication controls. The changed normalisation test checks both legacy and new settings, including an explicit request to enable updates. Existing release selection, download checksum and fake-spawn tests still run against synthetic inputs. The built main bundle has no release endpoint, download helper or shared update-stage cleanup. The fork installer configuration passed the installed electron-builder schema validator.

At the original local verification stage, Windows CI and physical acceptance were pending. No real FM scan or personal-data operation was carried out in that environment.

## Original Windows review CI

[Run 46300514271](https://github.com/lewisthornton/fm-scoutreporter/actions/runs/46300514271) passed on feature head a0e72d5b6426d38755803b665e1235d14a63cf8b, temporary merge commit 8d6924d07deabb6c6ff3a554aca2be0d242ec4e1. The Windows installer job 141464090184 passed frozen install, 401 application tests (zero failures), 43 reader tests (zero failed or skipped), Windows reader publish, desktop compilation, installer packaging, packaged smoke and artifact upload. The logs record that FM was not running; the sample scan and absent-FM error path passed.

Artifact: [scout-reporter-custom-windows](https://github.com/lewisthornton/fm-scoutreporter/actions/runs/46300514271/artifacts/15326106128), ID 15326106128. Archive SHA-256: 475d79bcce5d3dbe5ad08224d811c0c2ccf2f22eb4aec954f0d6d49032b89e46. This checksum identifies the artifact archive, not the executable within it. Job, log and artifact metadata were rechecked during closeout.

Owner-reported physical acceptance produced 11 passes and one not-applicable result. See [Windows acceptance](windows.md) for the corrected desktop CSV criterion, initial F9 failure and successful diagnostic retest. The original Linux failures above remain part of the historical record.

See [closeout verification](sr0-closeout.md) for the incremental telemetry change, independent audit disposition and remaining acceptance evidence.
