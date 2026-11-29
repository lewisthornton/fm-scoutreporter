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

Windows CI, installer packaging, packaged smoke (including the new update IPC and isolated SQLite checks) and all twelve physical checks are pending. No CI run, real FM scan, installer publication or personal-data operation occurred during SR0. Record pass/fail and revision before accepting this milestone.
