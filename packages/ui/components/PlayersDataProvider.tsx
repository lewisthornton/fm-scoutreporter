"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { parsePlayersCsv } from "@scoutreporter/core/parser/csv-parser";
import { groupPlayerAttributes } from "@scoutreporter/core/parser/attribute-grouper";
import { computeDatasetPotentials, type CaModelSet } from "@scoutreporter/core/fm27/potential";
import type { PlayerWithGroups } from "@scoutreporter/core/players";
import type { PlayerAttributes } from "@scoutreporter/core/types/player-attributes";
import {
  isStoredPlayerRecords,
  type ImportSource,
  type StoredPlayerRecords,
} from "@scoutreporter/core/storage/stored-records";
import { useStoredImport } from "./useStoredImport";
import { csvHasExplicitIdentity, decodeCsvDataset, encodeCsvDataset, legacyCsvDatasetId, newCsvDataset, scanDatasetId, validatedUids } from "@scoutreporter/core/storage/dataset-identity";

export type { PlayerWithGroups };

type PlayersDataState = {
  csvText: string | null;
  /** Set when the import came from records (a desktop scan) instead of a CSV. */
  source: ImportSource | null;
  players: PlayerWithGroups[];
  /** CA model used for potential projections; null when the import has no CA/PA (Standard view). */
  caModels: CaModelSet | null;
  datasetId: string | null;
  validUids: ReadonlySet<string>;
  identityPending: boolean;
  identityError: boolean;
};

type PlayersDataContextValue = {
  state: PlayersDataState;
  hydrated: boolean;
  setState: Dispatch<SetStateAction<PlayersDataState>>;
  /**
   * Import a CSV. Resolves false if it could not be persisted (storage blocked or full); the
   * in-memory state is updated either way.
   */
  setCsvText: (csvText: string) => Promise<boolean>;
  /** Import already-parsed records (a desktop scan). Resolves false if they could not be persisted. */
  importRecords: (players: PlayerAttributes[], source: ImportSource) => Promise<boolean>;
  clear: () => void;
};

/** IndexedDB key of the player import (also its old localStorage key, migrated on first load). */
export const PLAYERS_STORAGE_KEY = "importedPlayersCsv";
const STORAGE_KEY = PLAYERS_STORAGE_KEY;
/** The oldest imports were kept in sessionStorage under this key. */
const LEGACY_SESSION_KEY = "importedPlayersCsv";

const PlayersDataContext = createContext<PlayersDataContextValue | null>(null);

/** Parse a CSV export into the grouped dataset the app works with. */
export function parseAndGroup(csvText: string): Pick<PlayersDataState, "players" | "caModels"> {
  return groupRecords(parsePlayersCsv(csvText));
}

/** Group parsed player records (from a CSV or a desktop scan) into the dataset the app works with. */
export function groupRecords(parsed: PlayerAttributes[]): Pick<PlayersDataState, "players" | "caModels"> {
  const potentials = computeDatasetPotentials(parsed);
  return {
    players: parsed.map((p) => ({
      raw: p,
      grouped: groupPlayerAttributes(p),
      potential: potentials.byId.get(p.uniqueId) ?? null,
    })),
    caModels: potentials.available ? potentials.models : null,
  };
}

const EMPTY: PlayersDataState = { csvText: null, source: null, players: [], caModels: null, datasetId: null, validUids: new Set(), identityPending: false, identityError: false };

function csvState(csvText: string, datasetId: string | null): PlayersDataState {
  const parsed = parseAndGroup(csvText);
  return { csvText, source: null, ...parsed, datasetId, identityPending: false, identityError: false,
    validUids: validatedUids(parsed.players.map(p => p.raw), csvHasExplicitIdentity(csvText)) };
}

function recordsState(players: PlayerAttributes[], source: ImportSource): PlayersDataState {
  return { csvText: null, source, ...groupRecords(players), datasetId: scanDatasetId(source), validUids: validatedUids(players, !!scanDatasetId(source), true), identityPending: false, identityError: !scanDatasetId(source) };
}

/** State for a stored import: CSV text or a records object. Null when it is neither. */
function stateForStored(stored: unknown): PlayersDataState | null {
  const dataset = decodeCsvDataset(stored);
  if (dataset) return csvState(dataset.csv, dataset.datasetId);
  if (typeof stored === "string") return csvState(stored, null);
  if (isStoredPlayerRecords(stored)) return recordsState(stored.players, stored.source);
  return null;
}

export function PlayersDataProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [state, setState] = useState<PlayersDataState>(EMPTY);

  const { save, remove, hydrated } = useStoredImport(
    STORAGE_KEY,
    (stored) => {
      try {
        const loaded = stateForStored(stored) ?? { ...EMPTY, identityError: stored != null };
        const legacy = typeof stored === "string" && !loaded.datasetId;
        const next = legacy ? { ...loaded, identityPending: true } : loaded;
        setState(next);
        if (legacy) void legacyCsvDatasetId(stored, "scouting").then(datasetId => {
          setState(current => current === next ? { ...next, datasetId, identityPending: false } : current);
        }).catch(() => setState(current => current === next ? { ...next, identityPending: false, identityError: true } : current));
      } catch {
        setState({ ...EMPTY, identityError: true });
      }
    },
    LEGACY_SESSION_KEY,
  );

  const setCsvText = useCallback(
    async (csvText: string) => {
      const stored = newCsvDataset(csvText);
      const next = csvState(csvText, null);
      setState(next);
      const persisted = await save(encodeCsvDataset(stored));
      if (persisted) setState(current => current === next ? { ...next, datasetId: stored.datasetId } : current);
      return persisted;
    },
    [save],
  );

  const importRecords = useCallback(
    (players: PlayerAttributes[], source: ImportSource) => {
      setState(recordsState(players, source));
      const stored: StoredPlayerRecords = { kind: "records", version: 1, source, players };
      return save(stored);
    },
    [save],
  );

  const clear = useCallback(() => {
    setState(EMPTY);
    void remove();
  }, [remove]);

  const value = useMemo(
    () => ({ state, hydrated, setState, setCsvText, importRecords, clear }),
    [state, hydrated, setCsvText, importRecords, clear],
  );

  return (
    <PlayersDataContext.Provider value={value}>
      {children}
    </PlayersDataContext.Provider>
  );
}

export function usePlayersData() {
  const ctx = useContext(PlayersDataContext);
  if (!ctx) {
    throw new Error("usePlayersData must be used within PlayersDataProvider");
  }
  return ctx;
}
