import { csvHasExplicitIdentity } from "../parser/csv-parser";
import type { ImportSource } from "./stored-records";
import type { CareerSnapshot } from "./career-store";

export { csvHasExplicitIdentity };

/** Keep UID strings exact. A scan's numeric UID must also have been exactly representable. */
export function validatedUids(players: readonly { uniqueId: string }[], explicit: boolean, scan = false): Set<string> {
  const result = new Set<string>();
  if (!explicit) return result;
  const duplicates = new Set<string>();
  for (const { uniqueId } of players) {
    if (typeof uniqueId !== "string" || uniqueId !== uniqueId.trim() || !/^[1-9][0-9]*$/.test(uniqueId) || (scan && !Number.isSafeInteger(Number(uniqueId)))) continue;
    if (result.has(uniqueId)) duplicates.add(uniqueId);
    result.add(uniqueId);
  }
  for (const uid of duplicates) result.delete(uid);
  return result;
}

export function scanDatasetId(source: ImportSource | null): string | null {
  return source?.kind === "scan" && typeof source.label === "string" && typeof source.snapshotId === "string" &&
    /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/.test(source.snapshotId) && source.snapshotId === source.snapshotId.trim()
    ? `scan:${source.snapshotId}` : null;
}

/** Copies of one capture must agree; later, separately confirmed captures may legitimately differ. */
export function compatibleCaptureUids(
  datasetId: string | null, otherId: string | null,
  players: readonly { uniqueId: string; player: string; age: number; position: string }[],
  otherPlayers: readonly { uniqueId: string; player: string; age: number; position: string }[],
  validUids: ReadonlySet<string>, otherValidUids: ReadonlySet<string>,
): ReadonlySet<string> {
  if (!datasetId || datasetId !== otherId) return validUids;
  const others = new Map(otherPlayers.map(p => [p.uniqueId, p]));
  return new Set(players.filter(p => {
    if (!validUids.has(p.uniqueId)) return false;
    const match = others.get(p.uniqueId);
    return !match || (otherValidUids.has(p.uniqueId) && match.player === p.player && match.age === p.age && match.position === p.position);
  }).map(p => p.uniqueId));
}

export function confirmedCareerId(snapshot: Pick<CareerSnapshot, "careers" | "associations">, datasetId: string | null): string | null {
  const id = datasetId ? snapshot.associations.get(datasetId) : undefined;
  return id && snapshot.careers.some(c => c.id === id) ? id : null;
}

/** A scan marked active must not be paired with a partially persisted older cohort on restart. */
export function snapshotContextMatches(id: string, players: ImportSource | null, squad: ImportSource | null, staff: ImportSource | null): boolean {
  const expected = `scan:${id}`;
  return scanDatasetId(players) === expected && scanDatasetId(staff) === expected &&
    (players?.myClub ? scanDatasetId(squad) === expected : squad === null);
}

export interface StoredCsvDataset {
  kind: "csv-dataset";
  version: 1;
  datasetId: string;
  csv: string;
}

/** randomUUID requires a secure context, while getRandomValues also works on HTTP LAN sites. */
export function localUuid(random: Pick<Crypto, "getRandomValues"> & Partial<Pick<Crypto, "randomUUID">> = crypto): string {
  if (random.randomUUID) return random.randomUUID();
  const bytes = random.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map(b => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function newCsvDataset(csv: string): StoredCsvDataset {
  return { kind: "csv-dataset", version: 1, datasetId: `csv:${localUuid()}`, csv };
}

export function isStoredCsvDataset(value: unknown): value is StoredCsvDataset {
  const v = value as Partial<StoredCsvDataset> | null;
  return !!v && v.kind === "csv-dataset" && v.version === 1 && typeof v.csv === "string" &&
    typeof v.datasetId === "string" && /^csv:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v.datasetId) && v.datasetId === v.datasetId.trim();
}

const CSV_PREFIX = "scoutreporter:csv-dataset:";

/** A string envelope keeps the existing localStorage fallback working for website imports. */
export function encodeCsvDataset(value: StoredCsvDataset): string {
  return `${CSV_PREFIX}1\n${value.datasetId}\n${value.csv}`;
}

/** Returns null for a legacy/raw import, never treats an invalid envelope as a legacy dataset. */
export function decodeCsvDataset(value: unknown): StoredCsvDataset | null {
  if (isStoredCsvDataset(value)) return value;
  if (typeof value !== "string" || !value.startsWith(CSV_PREFIX)) return null;
  const first = value.indexOf("\n"), second = value.indexOf("\n", first + 1);
  const decoded = { kind: "csv-dataset", version: 1, datasetId: value.slice(first + 1, second), csv: value.slice(second + 1) };
  if (first < 0 || second < 0 || value.slice(0, first) !== `${CSV_PREFIX}1` || !isStoredCsvDataset(decoded)) {
    throw new Error("Invalid stored CSV dataset");
  }
  return decoded;
}

/** A pre-SR1 import can be explicitly associated as a particular saved dataset. New imports never
 * reuse this key: even reimporting identical bytes creates a fresh local capture identity. */
export async function legacyCsvDatasetId(csv: string, cohort: "scouting" | "squad"): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(csv));
  return `legacy:${cohort}:${Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("")}`;
}
