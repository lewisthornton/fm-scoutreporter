# Scout Reporter Custom

Personal desktop fork of [Scout Reporter by Sebastian Foder](https://github.com/SebastianFoder/fm-scoutreporter). See [fork development](docs/development.md) and the [roadmap](docs/roadmap.md).

Scouting tools for **Football Manager 27 and 26**. Import a player export from FM, or scan the game
directly with the desktop app, and rank players on weighted attributes and FM27 benchmark roles.

**Upstream website:** [fmscouting.sebastianfoder.com](https://fmscouting.sebastianfoder.com) ·
**Official desktop app:** [download for Windows](https://fmscouting.sebastianfoder.com/download)

<picture><source media="(prefers-color-scheme: dark)" srcset="apps/web/public/screenshots/squad-dark.png"><img src="apps/web/public/screenshots/squad-light.png" alt="Squad analysis: first and second eleven, thin cover and weak links"></picture>

## What it does

- **Players**: scores from your own attribute weights or the FM27 benchmark roles
  (from [FM Match Lab](https://github.com/caiograco289/Fm-Match-Lab)'s position study), a vs-age column, a
  development plan per player and a side-by-side compare. With CA and PA, a Potential score
  estimates each player at full potential, to find wonderkids.
- **Best XI** (a button on Players): the best eleven for a formation, with an optional transfer budget
- **Squad analysis**: your first and second eleven, gaps, weak spots, ageing starters and upgrades from your scouting
- **Staff**: staff scored on 17 roles, with **Best backroom** to pick the best combination to hire
- **Growth** (desktop): CA, PA and attribute changes between two scans of your save

The website reads CSV exports made with the views in `apps/web/public/*.fmf`; the site's
[How to use](https://fmscouting.sebastianfoder.com/how-to-use) page walks through it. Everything runs
in the browser: the CSV never leaves your machine.

<table>
<tr>
<td colspan="2"><picture><source media="(prefers-color-scheme: dark)" srcset="apps/web/public/screenshots/players-dark.png"><img src="apps/web/public/screenshots/players-light.png" alt="Player list: scores on your weights or an FM27 role, with Potential"></picture><br><b>Player list</b>: scores on your weights or an FM27 role, with Potential</td>
</tr>
<tr>
<td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="apps/web/public/screenshots/best-xi-dark.png"><img src="apps/web/public/screenshots/best-xi-light.png" alt="Best XI: the best eleven for a formation, within a budget"></picture><br><b>Best XI</b>: the best eleven for a formation, within a budget</td>
<td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="apps/web/public/screenshots/player-dark.png"><img src="apps/web/public/screenshots/player-light.png" alt="Player panel: click any player for their profile"></picture><br><b>Player panel</b>: click any player for their profile</td>
</tr>
<tr>
<td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="apps/web/public/screenshots/staff-dark.png"><img src="apps/web/public/screenshots/staff-light.png" alt="Staff: scored on 17 staff roles"></picture><br><b>Staff</b>: scored on 17 staff roles</td>
<td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="apps/web/public/screenshots/backroom-dark.png"><img src="apps/web/public/screenshots/backroom-light.png" alt="Best backroom: the staff to hire for every role"></picture><br><b>Best backroom</b>: the staff to hire for every role</td>
</tr>
</table>

The screenshots are made from Storybook with `bun run screenshots` (sample data, light and dark).

## Desktop app (Windows)

The desktop app has every screen of the website, plus **Scan search**: open a Player Search (or Staff
Search) in a running FM, press **F9**, and the players it found, with your own club, are in the app
a couple of seconds later. **Scan save** reads the whole save instead. No view or CSV export needed, and it includes real CA, PA and hidden
attributes (one switch turns those off). It only reads FM's memory; it never changes the game or
your save.

- **Custom installer:** build the unsigned review installer with `bun run desktop:dist` on Windows. Its filename starts with `Scout-Reporter-Custom-Setup-`.
- **Supported:** FM27 (27.0 and 27.1) and FM26 (26.3) on Windows, from Steam, Epic or Game Pass. A big FM
  patch can move the data the reader looks for; the app warns when the game version differs. Mac is
  planned.
- **Updates:** disabled pending a verified fork channel.
- Scans are stored under `%APPDATA%\Scout Reporter Custom\scans`.

## Development

Needs [Bun](https://bun.sh); the desktop reader also needs the .NET 10 SDK.

```bash
bun install
bun dev                  # website on http://localhost:3000
bun run test             # tests in every workspace
bun run lint
bun run storybook        # components on http://localhost:6006

bun run reader:build     # the memory reader: reader/dist/ScoutReporter.Reader.exe
bun run desktop:dev      # desktop app with hot-reloading pages
bun run desktop:dist     # Windows installer in apps/desktop/release
```

| Path | What |
|------|------|
| `apps/web` | Next.js website, also the desktop app's pages (built with `SCOUTREPORTER_TARGET=desktop`) |
| `apps/desktop` | Electron app: window, scanning, scan storage (SQLite) |
| `packages/core` | Shared logic: CSV parsing, scoring, roles and potential, Best XI, squad, staff, scan format |
| `packages/ui` | Shared React components and screens, styles and Storybook |
| `reader` | C# memory reader for FM ([README](reader/README.md), [re-pinning after a patch](reader/REPIN.md), [speed](reader/PERFORMANCE.md)) |

## Fork builds

The Windows workflow builds a review artifact. Production publication and desktop updates are disabled pending a separately approved fork release channel.

## Credits

The reader is adapted from [FMSuperScout](https://github.com/mavarobli/FMSuperScout) by mavarobli
(MIT, see `reader/LICENSE-FMSuperScout`). The FM27 role weights come from
[FM Match Lab](https://github.com/caiograco289/Fm-Match-Lab) by caiograco289
([Study 13b](https://github.com/caiograco289/Fm-Match-Lab/blob/main/docs/studies/13b-value-by-position-random.md),
attribute value by position), checked against Purity's
[FM-Arena position test](https://fm-arena.com/threads/attribute-importance-by-position-in-fm27-a-test-on-my-own-tactic.125/).
The age benchmarks, CA costs, staff weights and training research, and the role weights up to v1.23, come from
[jamiebolden/fm-scoring](https://github.com/jamiebolden/fm-scoring).
