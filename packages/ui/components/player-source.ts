import type { PlayerWithGroups } from "@scoutreporter/core/players";

export type PlayerCohort = "scouting" | "squad";

/** Growth rows represent the chronologically later capture, regardless of selector order. The
 * database's tie ordering can depend on the cached comparison, so equal timestamps are unsafe. */
export function growthProfileSource(a: { id: string; scannedAt: string } | undefined, b: { id: string; scannedAt: string } | undefined): string | null {
  if (!a || !b || a.id === b.id || a.scannedAt === b.scannedAt) return null;
  return a.scannedAt > b.scannedAt ? a.id : b.id;
}

/** Preserve the originating dataset, even when the other dataset has the same player UID. */
export function playerHref(id: string, cohort: PlayerCohort): string {
  return `/players/${encodeURIComponent(id)}?source=${cohort}`;
}

export type PlayerSourceResult =
  | { kind: "found"; player: PlayerWithGroups; cohort: PlayerCohort }
  | { kind: "ambiguous" }
  | { kind: "missing" };

/** Legacy links without a source are only resolved when one dataset matches. */
export function resolvePlayerSource(
  id: string | undefined,
  scouting: readonly PlayerWithGroups[],
  squad: readonly PlayerWithGroups[],
  cohort?: PlayerCohort,
): PlayerSourceResult {
  if (id === undefined) return { kind: "missing" };
  const scouted = cohort !== "squad" ? scouting.find((p) => p.raw.uniqueId === id) : undefined;
  const member = cohort !== "scouting" ? squad.find((p) => p.raw.uniqueId === id) : undefined;
  if (scouted && member) return { kind: "ambiguous" };
  if (scouted) return { kind: "found", player: scouted, cohort: "scouting" };
  if (member) return { kind: "found", player: member, cohort: "squad" };
  return { kind: "missing" };
}
