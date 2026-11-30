/**
 * Imports that did not come from a CSV: already-parsed records, for example from a desktop scan.
 * They are stored in the import store (IndexedDB) next to, and under the same keys as, CSV imports.
 */
import type { PlayerAttributes } from "@scoutreporter/core/types/player-attributes";
import type { StaffMember } from "@scoutreporter/core/staff/staff-parser";
import type { StaffAttributeKey } from "@scoutreporter/core/staff/staff-attributes";

/** Where a records import came from, for labels ("Scan of 14 Aug 2027"). */
export interface ImportSource {
  kind: "scan";
  label: string;
  snapshotId?: string;
  scannedAt?: string;
  gameDate?: string | null;
  /** How many the whole scan had, when only part of it was loaded (see LoadScope). */
  total?: number;
  /** Size of FM's search result, when only people from it (plus your club) were loaded. */
  search?: number;
  /** Your club in the save the scan came from (for "show my club" on the staff list). */
  myClub?: string | null;
  /**
   * Unique IDs of players your club owns who are out on loan elsewhere. The squad import only has
   * the players at your club, so "show my club" on the players list reads these too.
   */
  loanedOut?: string[];
}

export interface StoredPlayerRecords {
  kind: "records";
  version: 1;
  source: ImportSource;
  players: PlayerAttributes[];
}

export interface StoredStaffRecords {
  kind: "records";
  version: 1;
  source: ImportSource;
  staff: StaffMember[];
  columns: StaffAttributeKey[];
}

function isRecords(value: unknown): value is { kind: "records"; version: number; source: ImportSource } {
  const v = value as { kind?: unknown; version?: unknown; source?: unknown } | null;
  if (!v || typeof v !== "object" || v.kind !== "records" || v.version !== 1 || !v.source || typeof v.source !== "object") return false;
  const source = v.source as Partial<ImportSource>;
  return source.kind === "scan" && typeof source.label === "string";
}

export function isStoredPlayerRecords(value: unknown): value is StoredPlayerRecords {
  return isRecords(value) && Array.isArray((value as Partial<StoredPlayerRecords>).players);
}

export function isStoredStaffRecords(value: unknown): value is StoredStaffRecords {
  return (
    isRecords(value) &&
    Array.isArray((value as Partial<StoredStaffRecords>).staff) &&
    Array.isArray((value as Partial<StoredStaffRecords>).columns)
  );
}
