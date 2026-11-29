/**
 * The desktop app's preload API (`window.scoutReporterDesktop`): the only way the screens talk to
 * the Electron main process. Shared by apps/desktop (which implements it) and packages/ui (which
 * uses it when present). On the website it is undefined.
 */
import type { GrowthSort, PlayerGrowth } from "../scan/growth";
import type { ScanFile } from "../scan/schema";
import type { DesktopRelease } from "./releases";

/** One stored scan. */
export interface SnapshotInfo {
  id: string;
  /** UTC, ISO 8601. */
  scannedAt: string;
  gameDate: string | null;
  game: string;
  gameVersion: string | null;
  versionOk: boolean;
  manager: string | null;
  myClub: string | null;
  players: number;
  staff: number;
  database: string;
  /** True for the bundled sample scan (loaded without FM). */
  sample?: boolean;
  /** Size of the stored scan on disk. */
  bytes?: number;
  /** Players in FM's Player Search result when the scan ran (0 or missing: none found). */
  searchPlayers?: number;
  /** The same for FM's Staff Search. */
  searchStaff?: number;
  /** "search": the scan holds only FM's search result and your club. Missing or "full": the whole save. */
  scope?: ScanScope;
  /** Your own name for the scan; without one it is called after its in-game date. */
  name?: string;
  /** Starred: never deleted to make room for new scans (only when you delete it yourself). */
  favorite?: boolean;
}

/** Longest scan name kept. */
export const SNAPSHOT_NAME_MAX = 60;

/** A change to a stored scan: `name` (empty or null clears it) and `favorite`. */
export interface SnapshotPatch {
  name?: string | null;
  favorite?: boolean;
}

/** A scan name as stored: spaces collapsed, trimmed, at most SNAPSHOT_NAME_MAX characters. Empty: no name. */
export function cleanSnapshotName(name: unknown): string {
  return typeof name === "string" ? name.replace(/\s+/g, " ").trim().slice(0, SNAPSHOT_NAME_MAX).trim() : "";
}

/** Only the known fields of a patch sent by the renderer. */
export function normaliseSnapshotPatch(value: unknown): SnapshotPatch {
  const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  return {
    ...(v.name === null || typeof v.name === "string" ? { name: v.name } : {}),
    ...(typeof v.favorite === "boolean" ? { favorite: v.favorite } : {}),
  };
}

/**
 * What a scan keeps. "search": the people in FM's Player Search or Staff Search result when the
 * scan ran, plus your own club (an export of the search on screen). "full": the whole database.
 */
export type ScanScope = "search" | "full";

/**
 * Which part of a scan the screens load. A full FM database (about 400,000 players) is too much for
 * the window, so a big scan loads your club plus the players worth scouting. A scan that fits under
 * the limits is loaded whole. The scan file itself always keeps everyone, and Growth compares them all.
 */
export interface LoadScope {
  /** Players at or above this CA. */
  minCa: number;
  /** Plus young players up to this age... */
  youngMaxAge: number;
  /** ...with at least this PA. */
  youngMinPa: number;
  /** At most this many players (best CA first; your club always). */
  maxPlayers: number;
  /** Staff at or above this CA. */
  staffMinCa: number;
  maxStaff: number;
  /**
   * From a whole-save scan, load only people from FM's search result (plus your club), when the
   * scan has one. The app does not use it: it loads a whole-save scan by the limits
   * (DEFAULT_LOAD_SCOPE). A scan that kept only the search is loaded whole either way.
   */
  onlySearch: boolean;
}

/**
 * What the app loads from every scan: your club, plus players with CA 100 or more and young players
 * (21 or under) with PA 130 or more, at most 40,000, best CA first; staff with CA 80 or more, at most
 * 40,000. Fixed, not a setting: 40,000 players load in a few seconds, and the screens stay quick.
 */
export const DEFAULT_LOAD_SCOPE: LoadScope = {
  minCa: 100,
  youngMaxAge: 21,
  youngMinPa: 130,
  maxPlayers: 40_000,
  staffMinCa: 80,
  maxStaff: 40_000,
  onlySearch: false,
};

/** A stored scan as the screens get it: the loaded part, and the totals of the whole scan. */
export interface LoadedScan extends Omit<ScanFile, "schema" | "schemaVersion"> {
  totalPlayers: number;
  totalStaff: number;
  /** People in FM's search result in this scan (0: none). */
  searchPlayers: number;
  searchStaff: number;
  /** Whether only FM's search result (plus your club) was loaded. */
  bySearch: { players: boolean; staff: boolean };
  /** What the scan itself holds. */
  scope: ScanScope;
}

export interface GrowthQuery {
  /** Only players who gained at least this much CA. */
  minCaGain?: number;
  maxAge?: number;
  /** Player or club name contains. */
  query?: string;
  sort: GrowthSort;
  dir: "asc" | "desc";
  offset?: number;
  limit: number;
}

export interface GrowthPage {
  /** The requested page of players found in both scans. */
  rows: PlayerGrowth[];
  /** Players found in both scans that match the filters. */
  total: number;
  /** Players in the later scan with no earlier scan (youth intakes, newly loaded leagues). */
  newPlayers: number;
  /** In-game days between the scans, when both have a date. */
  days: number | null;
}

export interface DesktopSettings {
  /** Scans to keep, not counting starred ones; older ones are deleted after each new scan. */
  retention: number;
  /** F9 starts a search scan from anywhere (also inside FM) while the app runs. */
  hotkey: boolean;
  /** Which half of FM's database to scan. */
  database: "men" | "women" | "both";
  /** Hide CA, PA and hidden attributes (for players who consider them cheating). */
  hideHidden: boolean;
  /** Legacy preference, normalised to false in the custom desktop. */
  checkUpdates: boolean;
  /** Send anonymous page views to the self-hosted Umami (stats.sebastianfoder.com). Nothing from the save. */
  usageStats: boolean;
  /**
   * The language picked in the header (a locale code like "fr"), or null to follow Windows. The app
   * keeps it here because its scoutreporter:// pages can't hold cookies: app-origin.ts sends it on
   * to the page server as the NEXT_LOCALE cookie.
   */
  language: string | null;
}

export const DEFAULT_DESKTOP_SETTINGS: DesktopSettings = {
  retention: 10,
  hotkey: true,
  database: "men",
  hideHidden: false,
  checkUpdates: false,
  usageStats: true,
  language: null,
};


export interface ScanProgress {
  phase: string;
  /** 0..1 */
  progress: number;
}

export type ScanOutcome =
  | { ok: true; snapshot: SnapshotInfo; log: string[] }
  | {
      ok: false;
      /** The reader's error code: not-running, no-access, not-loaded, nothing-found, too-much-unread, no-search, busy, failed, missing-reader. */
      code: string;
      message: string;
      log: string[];
    };

/** What the app knows about updates. */
export interface UpdateState {
  /** The running version. */
  current: string;
  /** The newest desktop release found, when a check succeeded. */
  latest: DesktopRelease | null;
  /** latest is newer than current. */
  available: boolean;
  /** When the last check finished (ISO), null before the first. */
  checkedAt: string | null;
  checking: boolean;
  /** Why the last check or update failed. */
  error: string | null;
  /** Installing an update: downloading (0..1), then starting the installer (the app then closes). */
  install: { phase: "downloading" | "verifying" | "starting"; progress: number } | null;
}

export interface DesktopBridge {
  /** The desktop app's version. */
  version: string;
  /**
   * Run the reader against FM. "search": keep FM's Player Search or Staff Search result and your
   * club (what F9 does). "full": keep the whole save. Resolves when the scan is stored (or failed).
   */
  scan(scope: ScanScope): Promise<ScanOutcome>;
  /** Progress of a running scan (also one started with F9). Returns an unsubscribe. */
  onScanProgress(listener: (progress: ScanProgress) => void): () => void;
  /** Every finished scan, including F9 scans. Returns an unsubscribe. */
  onScanFinished(listener: (outcome: ScanOutcome) => void): () => void;
  /** Stored scans, newest first. */
  listSnapshots(): Promise<SnapshotInfo[]>;
  /** The part of a stored scan the screens load (see LoadScope and the load setting). */
  loadSnapshot(id: string): Promise<LoadedScan>;
  /** Growth between two stored scans, filtered, sorted and paged. */
  compareSnapshots(fromId: string, toId: string, query: GrowthQuery): Promise<GrowthPage>;
  deleteSnapshot(id: string): Promise<void>;
  /** Rename a stored scan, or star it (starred scans are never deleted to make room). */
  updateSnapshot(id: string, patch: SnapshotPatch): Promise<SnapshotInfo>;
  /** Store the bundled sample scan as a snapshot, to try the app without FM. */
  loadSampleScan(): Promise<ScanOutcome>;
  getSettings(): Promise<DesktopSettings>;
  setSettings(patch: Partial<DesktopSettings>): Promise<DesktopSettings>;
  /** Open the folder with the stored scans and diagnostics. */
  openDataFolder(): Promise<void>;
  /** What the app knows about updates now (no new check). */
  getUpdateState(): Promise<UpdateState>;
  /** Compatibility endpoint returning the disabled update state in custom builds. */
  checkForUpdate(): Promise<UpdateState>;
  /** Compatibility endpoint returning the disabled state without launching an installer. */
  installUpdate(): Promise<UpdateState>;
  /** Every change in the update state (checks, download progress). Returns an unsubscribe. */
  onUpdateState(listener: (state: UpdateState) => void): () => void;
}

/** The IPC channel names behind the bridge (main process and preload). */
export const IPC = {
  scan: "sr:scan",
  scanProgress: "sr:scan-progress",
  scanFinished: "sr:scan-finished",
  listSnapshots: "sr:list-snapshots",
  loadSnapshot: "sr:load-snapshot",
  compareSnapshots: "sr:compare-snapshots",
  deleteSnapshot: "sr:delete-snapshot",
  updateSnapshot: "sr:update-snapshot",
  loadSample: "sr:load-sample",
  getSettings: "sr:get-settings",
  setSettings: "sr:set-settings",
  openDataFolder: "sr:open-data-folder",
  getUpdateState: "sr:get-update-state",
  checkForUpdate: "sr:check-for-update",
  installUpdate: "sr:install-update",
  updateState: "sr:update-state",
} as const;

/** A whole number within [min, max], or `fallback`. */
function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  return value === null || value === undefined || value === "" || !Number.isFinite(n) ? fallback : Math.min(max, Math.max(min, Math.round(n)));
}

/** Clamp and fill settings read from disk or sent by the renderer. Old fields (scanMode, load) are dropped. */
export function normaliseSettings(value: unknown): DesktopSettings {
  const v = (value && typeof value === "object" ? value : {}) as Partial<DesktopSettings>;
  return {
    retention: clampInt(v.retention, 1, 500, DEFAULT_DESKTOP_SETTINGS.retention),
    hotkey: typeof v.hotkey === "boolean" ? v.hotkey : DEFAULT_DESKTOP_SETTINGS.hotkey,
    database: v.database === "women" || v.database === "both" ? v.database : "men",
    hideHidden: v.hideHidden === true,
    checkUpdates: false, // The custom desktop has no release channel.
    usageStats: v.usageStats !== false,
    // A short language code; the page server ignores one it doesn't have.
    language: typeof v.language === "string" && /^[a-z]{2,3}$/.test(v.language) ? v.language : null,
  };
}
