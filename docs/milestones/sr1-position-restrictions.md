# SR1 proposal for approval

A manager can open a squad player's profile, tick one or more excluded positions and undo each choice. For a left-footed D (RL), excluding DR preserves DL. Feet do not trigger exclusions in this milestone.

## Identity and persistence contract

Store a versioned set of PositionSlot values per confirmed career workspace and observed FM Unique ID. Keep this store separate from imports so rules can be removed regardless of the current formation. The workspace is a user-created local container. Its key identifies their choice and makes no claim to be an observed FM save identifier. Create/select the container explicitly and associate each new CSV or scan with it before reusing restrictions. Bind that choice to the persisted import or snapshot so restart can restore it. A new unassociated import must never inherit the last active career by default. Switching contexts invalidates all cached candidate lists. A storage failure must be visible before promising persistence.

| Input or change | Resolution |
| --- | --- |
| CSV | Require a recognised UID header and an unambiguous nonblank valid UID. Legacy column-order assumptions alone cannot authorise reuse. Ask which career contains this import. |
| F9 or Scan save | Use the observed positive FM uid from the reader. Both become string UIDs in convert.ts. A snapshot ID is local to one capture. Manager, club, date and database selection cannot uniquely identify a save. Require explicit career association. |
| Restart, later dates, changed club | Restore a restriction only for the same associated workspace and UID. Retain dormant choices when a player leaves the squad. Dates, clubs and names are display fields. |
| Duplicate names or reused UID across saves | Separate by UID within the confirmed workspace and by workspace across careers. Quarantine conflicting UID records within an import or incompatible cross-cohort evidence. Ask the user to resolve the input. |
| Blank, duplicate, malformed or ambiguous UID | Disable persistent editing for the affected rows with a reason and guidance to re-export with Unique ID. Never match by name or row order. A separate import cannot silently inherit an unresolved row's rules. |

Use the existing import-store IndexedDB facility or an equivalent transactional store with per-player writes. Keep changes across import replacement. Avoid whole-workspace read/modify/write races and notify other open views after committing. Older installs start with empty rules. The UI should identify the career and player being edited, including when the panel resolves a scouting record before the matching squad record.

## Eligibility boundary

Use PositionSlot from position-slots.ts: GK, DL, DC, DR, WBL, WBR, DM, ML, MC, MR, AML, AMC, AMR, ST. FormationSpot is mapped through SPOT_SLOT. Display translated names, persist the canonical values. Apply explicit exclusions after imported familiarity and before adding a candidate for a slot. Preserve raw FM position text/ratings, attributes, projections and all unrestricted benchmark scores.

| Consumer | Required implementation boundary |
| --- | --- |
| Squad first XI, second XI and cover | Filter SquadClient's slot construction before analyseSquad. Its two selection passes, depth count, alternatives, rest-of-squad best-fit and status comparisons must all use eligible candidates. Keep the observed FM team sheet intact. |
| Recruitment upgrades | Compare each scout against the new eligible incumbent or vacancy in findUpgrades. Join restrictions across scouting/squad copies only with confirmed identical identity and career. |
| Best XI | Filter the slot/role candidate groups in BestXiClient before solveBestXi and xiCostRange, including potential mode. Preserve all pre-existing budget and player-wide exclusion settings. SR1 does not add a combined pool. |
| Best eligible position | Compute over eligible sides in the selected formation. Distinguish an ability profile's best benchmark from a recommended assignment. Show “No eligible position” if all applicable sides are excluded. |

Identical slot/role keys have identical candidate sets, so the solver can keep its existing grouped matrix. DC applies to every central defensive spot. Two eligible spots cannot consume one UID twice. Preserve Squad's null vacancy and Best XI's slot-infeasible result. Explain when restrictions affected the choices and link to the editor. Do not relax them.

## UI and acceptance tests

Place a labelled “Excluded positions” checkbox group in the shared squad player profile, accessible from the side panel and full page. Show active exclusions on the squad view and a clear/remove action. Use native keyboard controls, visible focus, text labels independent of colour, announced save/error status and focus restoration on close.

Run the following with synthetic records in CSV and desktop record workflows as applicable:

1. A D (RL) loses DR only. Adding DL removes both. Removing DR restores exactly the baseline DR score and eligibility.
2. Verify first XI, second XI, all depth lists/counts, best-fit and scouting upgrades after each edit. An alternative starter changes the comparison threshold. A vacant slot accepts an eligible target.
3. Repeat DC twice and use one eligible centre-back. Check distinct picks, explicit vacancy and slot-infeasible Best XI. Apply the same checks with budget and potential modes.
4. Reimport the same UID with a new date, changed display name and changed club in the confirmed career. Restart and verify persistence. A different player with the same name is unaffected.
5. Use the same UID in two careers. Switch between them, replace an import, and open a fresh unassociated scan. Check that no restrictions cross the boundary. Test both F9 and full-save records.
6. Reject persistent edits for absent/ambiguous IDs and conflicting records. Preserve unrelated valid rows. Simulate failed storage and verify feedback.
7. Compare a clean pre-SR1 profile and an empty restriction set against baseline XI, raw attributes, position strings, grades and scores. Verify clear-all restores these results.
8. Edit from keyboard in panel/full page. Confirm focus, read-back, undo, immediate updates across screens, restart and clear feedback on a player with no eligible slots.

Approval of the explicit workspace-association interaction is outstanding. No SR1 code is part of SR0.
