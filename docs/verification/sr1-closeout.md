# SR1 independent audit closeout

The approved incremental corrections are based on the original SR1 feature head `0b30a47918fa632ed9d3915e7b97bc705c4cbcb8`, tree `c21c76e036ab34789440fb7c2a1ab36a77413cba`. PR #4 was verified open and unmerged on that head; remote master was `2577da7d4814e05f1354b2d9cad2b68f27479a09`. The original implementation and published history are preserved. No publication, merge, release or live FM operation was performed.

## Independent audit

The supplied independent source audit identified no critical or high-severity findings and approved the architecture, normal-operation career isolation, shared eligibility boundary, transactional storage, raw-score preservation, observed team-sheet handling and existing optimiser integration.

| Finding | Severity | Local disposition |
| --- | --- | --- |
| SR1-A01 | Medium | Corrected and regression-verified: fail closed on invalid persisted restrictions and associations, including unknown record versions. |
| SR1-A02 | Medium | Corrected and regression-verified: pause the affected associated cohort when its player identity is unresolved. |
| SR1-A03 | Low | Deferred: full-page profile provenance can be refreshed against a replacement dataset; retain existing career label and dataset-specific editor key. |
| SR1-A04 | Low | Accepted safeguard: associations are immutable; explicit reassociation/deletion is deferred. |
| SR1-A05 | Low | Corrected historical [SR0 acceptance](sr0-closeout.md) and [Windows record](windows.md), without inventing missing checksums or claiming witnessed physical tests. |

## Reproduction and correction

The baseline production web build was exercised with a disposable Chromium profile and a synthetic eleven-player CSV. A D (RL) player's DR exclusion prevented a complete Best XI. Replacing the restriction's record version with 99, replacing the association's version with 99, importing a duplicate UID, or importing a missing UID all restored an otherwise unavailable DR assignment. The four assertion failures showed an actual DR pick instead of a paused calculation. A separate storage regression failed because a write to a valid rule was accepted despite an invalid association record elsewhere. No real user data was accessed or modified.

- SR1-A01: any malformed, unsupported or dangling record invalidates the recommendation snapshot for all careers and cohorts. Reading still preserves independently valid records. All career writes perform the same integrity validation inside the serialized write transaction before mutation, including clearing and renaming. No automatic repair, deletion, reset or format migration was introduced. Unreadable storage continues to fail closed; known raw data remains browsable.
- SR1-A02: distinguish validated rules (including empty), intentionally unassociated data and unresolved eligibility. Affected associated cohorts pause automatic calculations rather than attempting a partial UID join. This is deliberately conservative because duplicate/missing UIDs make the existing UID-keyed squad metadata, observed team-sheet comparison, candidate maps and rest analysis unreliable for individual quarantine. No restriction is applied to a possibly unrelated player. A separately valid cohort remains available; recruitment is paused when its scouting or squad input is unavailable. Fully unassociated imports with readable valid storage preserve SR0 behaviour. Candidate builders independently reject unresolved decisions using null, not an empty exclusion set; the UI prevents the resulting empty pool from being presented as genuine vacancy or budget infeasibility. No solver or benchmark changes.
- Profiles do not claim known eligibility when paused; editing is disabled. A read-only roster maintains raw squad browsing while paused, showing observed FM picked positions where the source has a validated UID and that column, and no fabricated join for ambiguous rows. Re-export with valid Unique IDs or reload and explicitly associate a valid capture to restore recommendations. No match by name, approximate identity or row order.

The global integrity scan is linear in the small career record store on each write. A single invalid record can disable all career operations even when unrelated records appear sound. A single invalid identity pauses the associated cohort even when other rows are individually valid. These restrictions are intentional limitations, not claims that every record is corrupt. More granular recovery or quarantine is outside scope.

The paused Squad roster links locally validated rows to raw profiles, but ambiguous rows show raw names and positions without pretending their UID can identify a profile or team-sheet entry. Full-page/scouting duplicate-UID navigation retains existing provenance limitations with editing disabled; individual ambiguous profiles are not guaranteed to be addressable. External storage changes are handled on snapshot refresh/reload, not by continuous corruption monitoring. A final fresh-context read-only review found no critical or important recommendation/storage integrity defect; these minor limitations are retained within the approved scope. Do not reset or automatically repair a profile to resume recommendations.

## Local verification

Linux, Node 24.22.3, Bun 1.4.4, .NET SDK 10.0.404; external tooling only, no dependency or lockfile changes. The reviewed original SR1 ran 432 app and 43 reader tests. New coverage comprises four additional app tests, including transactional refusal without destroying valid records, invalid restriction/association availability, duplicate/missing/malformed/conflicting capture identities, separate careers, intentionally unassociated data, restored and cleared rules, and both candidate builders, repeated DCs, potential, budget, cost range and recruitment. Existing tests remain intact.

| Check | Closeout local result |
| --- | --- |
| `bun install --frozen-lockfile` | Pass, lockfile unchanged. |
| `bun run test` | 436 pass, 0 fail, 23 files on serial rerun. The first run alongside builds failed the existing 60k-player performance timing assertion in parsing (201 ms to 8529 ms); serial rerun passed without modifying the test or parser. |
| `bun run lint` | Pass. |
| `NEXT_TURBOPACK_EXPERIMENTAL_USE_SYSTEM_TLS_CERTS=1 bun run build` | Pass, with the existing system CA opt-in. |
| `bun run build-storybook` | Failed at `os.networkInterfaces()`, `uv_interface_addresses`, errno 1; same host limitation as SR0/SR1. |
| `bun run reader:test` | 43 pass, 0 failed or skipped. |
| `bun run reader:build` | Failed at ILLink `ComputeManagedAssemblies`, MSB4216/MSB4027; same host limitation. No reader or trim changes. |
| `node_modules/.bin/tsc --noEmit -p apps/desktop` | Pass. |
| `node apps/desktop/scripts/build.mjs main` | Pass: main, preload, DB process. |
| `NEXT_TURBOPACK_EXPERIMENTAL_USE_SYSTEM_TLS_CERTS=1 node apps/desktop/scripts/build.mjs web` | Pass. |
| `node --check apps/desktop/scripts/smoke.mjs` | Pass; packaged execution not available locally. |

The browser integration checked actual Best XI and Squad outputs after both corrupted record types, confirming a clear pause, absence of a fabricated vacancy or budget result, raw observed roster and disabled editor. Duplicate and missing UID scenarios first confirmed valid unassociated recommendations, then paused the associated scouting cohort and its recruitment comparison while the valid squad remained available. Explicit valid replacement restored the original DR exclusion; removing it restored the DR assignment. The final browser probe used only disposable contexts and synthetic CSVs, blocked external page requests, and passed. An intermediate probe had correctly detected missing observed roster browsing before the read-only fallback was added. The original eight browser acceptance scenarios also passed again, including cross-tab changes, unreadable storage and CSV fallback (with the more accurate unknown-association label).

The packaged smoke adds an unsupported-version restriction fixture at the end of its existing disposable profile workflow, checks both recommendation views pause and the roster/profile remain accessible, with editing disabled. Existing SR0 and SR1 assertions are retained. New hosted CI and the closeout revision's [12-point physical Windows checklist](windows.md#sr1-review-installer-targeted-acceptance-pending) remain unexecuted. Use the closeout installer, not the original SR1 artifact.

## Historical evidence and scope

Both original hosted review CI jobs passed, including the packaged smoke; [original SR1 CI identifiers and archive digest](sr1.md#original-sr1-hosted-ci) are recorded separately. Final SR0 acceptance is now recorded with owner-reported physical checks distinguished from hosted job evidence. No solver, scoring, reader, package identity, storage path, upstream revision, release mechanism, dependency or CI workflow change. SR2 remains deferred and SR3 is not authorised. The closeout is for independent publication review, not merge approval.
