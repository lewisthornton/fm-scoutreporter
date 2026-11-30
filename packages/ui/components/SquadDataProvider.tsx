"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { groupRecords, parseAndGroup, type PlayerWithGroups } from "./PlayersDataProvider";
import type { PlayerAttributes } from "@scoutreporter/core/types/player-attributes";
import {
  isStoredPlayerRecords,
  type ImportSource,
  type StoredPlayerRecords,
} from "@scoutreporter/core/storage/stored-records";
import { useStoredImport } from "./useStoredImport";
import type { ImportMessage } from "./ImportPanel";
import type { CaModelSet } from "@scoutreporter/core/fm27/potential";
import { parseSquadFields, type SquadColumns, type SquadFields } from "@scoutreporter/core/squad/squad-fields";
import { csvHasExplicitIdentity, decodeCsvDataset, encodeCsvDataset, legacyCsvDatasetId, newCsvDataset, scanDatasetId, validatedUids } from "@scoutreporter/core/storage/dataset-identity";

type SquadDataState = {
  csvText: string | null;
  /** Set when the squad came from records (a desktop scan) instead of a CSV. */
  source: ImportSource | null;
  players: PlayerWithGroups[];
  /** Set when the export has CA and PA (Hidden Attributes view). */
  caModels: CaModelSet | null;
  /** Squad-only columns (team sheet, squad status, injuries, coach stars…) by Unique ID. */
  fields: Map<string, SquadFields>;
  /** Which squad-only columns the export had (none for a plain player export). */
  columns: SquadColumns | null;
  datasetId: string | null;
  validUids: ReadonlySet<string>;
  identityPending: boolean;
  identityError: boolean;
};

/** `error` is a key in importer.messages: translate it where it is shown. */
export type SquadImportResult = { ok: true; persisted: boolean } | { ok: false; error: ImportMessage };

type SquadDataContextValue = {
  state: SquadDataState;
  hydrated: boolean;
  /** Parse and store a squad export (Standard or Hidden Attributes view). */
  importCsv: (csvText: string) => Promise<SquadImportResult>;
  /** Use already-parsed records (a desktop scan) as the squad. They carry no squad-only columns. */
  importRecords: (players: PlayerAttributes[], source: ImportSource) => Promise<SquadImportResult>;
  clear: () => void;
};

/**
 * Separate from the player (scouting) import, so a squad can be checked against scouting targets.
 * IndexedDB key (also its old localStorage key, migrated on first load).
 */
export const SQUAD_STORAGE_KEY = "importedSquadCsv";

const EMPTY: SquadDataState = {
  csvText: null,
  source: null,
  players: [],
  caModels: null,
  fields: new Map(),
  columns: null,
  datasetId: null,
  validUids: new Set(),
  identityPending: false,
  identityError: false,
};

const SquadDataContext = createContext<SquadDataContextValue | null>(null);

function stateFor(csvText: string, datasetId: string | null = null): SquadDataState | null {
  const parsed = parseAndGroup(csvText);
  if (!parsed.players.some((p) => p.raw.position.trim() !== "")) return null;
  const squad = parseSquadFields(csvText);
  return { csvText, source: null, ...parsed, fields: squad.byId, columns: squad.columns, datasetId, identityPending: false, identityError: false,
    validUids: validatedUids(parsed.players.map(p => p.raw), csvHasExplicitIdentity(csvText)) };
}

function stateForRecords(players: PlayerAttributes[], source: ImportSource): SquadDataState | null {
  const parsed = groupRecords(players);
  if (!parsed.players.some((p) => p.raw.position.trim() !== "")) return null;
  return { csvText: null, source, ...parsed, fields: new Map(), columns: null, datasetId: scanDatasetId(source), identityPending: false, identityError: !scanDatasetId(source),
    validUids: validatedUids(players, !!scanDatasetId(source), true) };
}

function stateForStored(stored: unknown): SquadDataState | null {
  const dataset = decodeCsvDataset(stored);
  if (dataset) return stateFor(dataset.csv, dataset.datasetId);
  if (typeof stored === "string") return stateFor(stored);
  if (isStoredPlayerRecords(stored)) return stateForRecords(stored.players, stored.source);
  return null;
}

export function SquadDataProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<SquadDataState>(EMPTY);

  const { save, remove, hydrated } = useStoredImport(SQUAD_STORAGE_KEY, (stored) => {
    try {
      const loaded = stateForStored(stored) ?? { ...EMPTY, identityError: stored != null };
      const legacy = typeof stored === "string" && !loaded.datasetId;
      const next = legacy ? { ...loaded, identityPending: true } : loaded;
      setState(next);
      if (legacy) void legacyCsvDatasetId(stored, "squad").then(datasetId => {
        setState(current => current === next ? { ...next, datasetId, identityPending: false } : current);
      }).catch(() => setState(current => current === next ? { ...next, identityPending: false, identityError: true } : current));
    } catch {
      setState({ ...EMPTY, identityError: true });
    }
  });

  const importRecords = useCallback(
    async (players: PlayerAttributes[], source: ImportSource): Promise<SquadImportResult> => {
      const next = stateForRecords(players, source);
      if (!next) return { ok: false, error: "noScanSquad" };
      setState(next);
      const stored: StoredPlayerRecords = { kind: "records", version: 1, source, players };
      return { ok: true, persisted: await save(stored) };
    },
    [save],
  );

  const importCsv = useCallback(
    async (csvText: string): Promise<SquadImportResult> => {
      const next = stateFor(csvText);
      if (!next) {
        return { ok: false, error: "noSquadPlayers" };
      }
      const stored = newCsvDataset(csvText);
      setState(next);
      const persisted = await save(encodeCsvDataset(stored));
      if (persisted) setState(current => current === next ? { ...next, datasetId: stored.datasetId } : current);
      return { ok: true, persisted };
    },
    [save],
  );

  const clear = useCallback(() => {
    setState(EMPTY);
    void remove();
  }, [remove]);

  const value = useMemo(
    () => ({ state, hydrated, importCsv, importRecords, clear }),
    [state, hydrated, importCsv, importRecords, clear],
  );

  return <SquadDataContext.Provider value={value}>{children}</SquadDataContext.Provider>;
}

export function useSquadData() {
  const ctx = useContext(SquadDataContext);
  if (!ctx) throw new Error("useSquadData must be used within SquadDataProvider");
  return ctx;
}
