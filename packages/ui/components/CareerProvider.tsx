"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { PlayerWithGroups } from "@scoutreporter/core/players";
import type { PositionSlot } from "@scoutreporter/core/position-slots";
import { associateDataset, clearPositionRestrictions, createCareer, readCareerSnapshot, renameCareer, selectCareer, setPositionRestriction, subscribeCareers, type CareerSnapshot } from "@scoutreporter/core/storage/career-store";
import { usePlayersData } from "./PlayersDataProvider";
import { useSquadData } from "./SquadDataProvider";
import { compatibleCaptureUids, confirmedCareerId } from "@scoutreporter/core/storage/dataset-identity";
import { useDesktop } from "../desktop/DesktopProvider";
import { candidateExclusions, resolveRecommendationPolicy, type RecommendationPolicy } from "@scoutreporter/core/position-eligibility";

type Cohort = "scouting" | "squad";
const EMPTY_SLOTS: ReadonlySet<PositionSlot> = new Set();
const EMPTY_SNAPSHOT: CareerSnapshot = { careers: [], selectedId: null, associations: new Map(), restrictions: new Map(), invalidRecords: false };

function useCareerState() {
  const [snapshot, setSnapshot] = useState<CareerSnapshot>(EMPTY_SNAPSHOT);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const sequence = useRef(0);
  const refresh = useCallback(async () => {
    const generation = ++sequence.current;
    try {
      const result = await readCareerSnapshot();
      if (generation === sequence.current) { setSnapshot(result); setStatus("ready"); }
      return result;
    } catch (error) {
      if (generation === sequence.current) setStatus("error");
      throw error;
    }
  }, []);
  useEffect(() => {
    const read = () => { void refresh().catch(() => {}); };
    const unsubscribe = subscribeCareers(read);
    read();
    // Invalidate any pending read on unmount, not just the first read of this effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return () => { sequence.current++; unsubscribe(); };
  }, [refresh]);

  const mutate = useCallback(async (fn: () => Promise<unknown>) => {
    try { await fn(); }
    catch (error) { await refresh().catch(() => {}); throw error; }
    if ((await refresh()).invalidRecords) throw new Error("Career storage integrity cannot be established");
  }, [refresh]);
  return { snapshot, status, mutate };
}

const CareerContext = createContext<ReturnType<typeof useCareerState> | null>(null);

export function CareerProvider({ children }: { children: React.ReactNode }) {
  const value = useCareerState();
  return <CareerContext.Provider value={value}>{children}</CareerContext.Provider>;
}

export function useCareerManagement() {
  const context = useContext(CareerContext);
  if (!context) throw new Error("CareerProvider missing");
  const { snapshot, status, mutate } = context;
  return {
    snapshot, status,
    create: (name: string) => mutate(async () => { const career = await createCareer(name); await selectCareer(career.id); }),
    rename: (id: string, name: string) => mutate(() => renameCareer(id, name)),
    select: (id: string) => mutate(() => selectCareer(id)),
    associate: (datasetId: string, careerId: string) => mutate(() => associateDataset(datasetId, careerId)),
  };
}

function useIdentityContext(cohort: Cohort) {
  const context = useContext(CareerContext);
  const { state: scouting } = usePlayersData();
  const { state: squad } = useSquadData();
  const state = cohort === "scouting" ? scouting : squad;
  const other = cohort === "scouting" ? squad : scouting;
  const snapshot = context?.snapshot ?? EMPTY_SNAPSHOT;
  const careerId = confirmedCareerId(snapshot, state.datasetId);
  const careerName = snapshot.careers.find(c => c.id === careerId)?.name ?? null;
  const valid = useMemo(() => compatibleCaptureUids(state.datasetId, other.datasetId, state.players.map(p => p.raw), other.players.map(p => p.raw), state.validUids, other.validUids),
    [state.datasetId, state.players, state.validUids, other.datasetId, other.players, other.validUids]);
  const policy = useMemo<RecommendationPolicy>(() => context?.status !== "ready" || state.identityPending
    ? { kind: "blocked", reason: "storage" }
    : resolveRecommendationPolicy(snapshot, state.datasetId, state.players, valid, state.identityError),
    [context?.status, state.identityPending, state.identityError, state.datasetId, state.players, snapshot, valid]);
  return { context, state, valid, careerId: careerName ? careerId : null, careerName, snapshot, policy };
}

/** Only a particular dataset's confirmed career and validated UID may supply exclusion rules. */
export function useCareerEligibility(cohort: Cohort) {
  const { context, state, valid, careerId, snapshot, policy } = useIdentityContext(cohort);
  const desktop = useDesktop();
  const rules = careerId ? snapshot.restrictions.get(careerId) : undefined;
  const candidateExcludedFor = useCallback((p: PlayerWithGroups) => candidateExclusions(policy, p.raw.uniqueId), [policy]);
  const excludedFor = useCallback((p: PlayerWithGroups) => candidateExcludedFor(p) ?? EMPTY_SLOTS, [candidateExcludedFor]);
  const hasRestrictions = useMemo(() => policy.kind === "associated" && !!rules && [...rules].some(([uid, slots]) => valid.has(uid) && slots.size > 0), [valid, rules, policy]);
  const pauseReason = policy.kind === "blocked" && (policy.reason !== "storage" || context?.status === "error") ? policy.reason : null;
  return { excludedFor, candidateExcludedFor, careerId, hasRestrictions, loading: policy.kind === "blocked" || state.identityPending || !!desktop?.loading, pauseReason };
}

/** A profile edits only the record actually opened by the user, never a name/UID-only match. */
export function usePlayerRestrictions(player: PlayerWithGroups, cohort?: Cohort) {
  const { state: scouting } = usePlayersData();
  const { state: squad } = useSquadData();
  const source = cohort ?? (scouting.players.includes(player) ? "scouting" : squad.players.includes(player) ? "squad" : undefined);
  const { context, state, valid, careerId, careerName, snapshot, policy } = useIdentityContext(source ?? "scouting");
  const desktop = useDesktop();
  const uid = player.raw.uniqueId;
  const reason = policy.kind === "blocked" ? policy.reason
    : !source || !state.players.includes(player) || !valid.has(uid) ? "invalidIdentity"
    : !context || context.status !== "ready" || state.identityPending || desktop?.loading ? "storage"
    : !careerId ? "unassociated" : null;
  const excluded = source && careerId && valid.has(uid) && state.players.includes(player)
    ? snapshot.restrictions.get(careerId)?.get(uid) ?? EMPTY_SLOTS : EMPTY_SLOTS;

  const mutate = async (fn: (id: string) => Promise<void>) => {
    if (reason || !context || !careerId) throw new Error("Player restriction identity unavailable");
    await context.mutate(() => fn(careerId));
  };
  return {
    careerName, reason, excluded, eligibilityUnknown: policy.kind === "blocked" || !!desktop?.loading || !source || !state.players.includes(player) || (!!careerId && !valid.has(uid)),
    setExcluded: (slot: PositionSlot, value: boolean) => mutate(id => setPositionRestriction(id, uid, slot, value)),
    clear: () => mutate(id => clearPositionRestrictions(id, uid)),
  } as const;
}
