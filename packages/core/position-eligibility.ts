import { parsePositionSlots, type PositionSlot } from "./position-slots";
import type { PlayerWithGroups } from "./players";
import { weightedAverage } from "./fm27/benchmarks";
import { parseTransferValue, valueEstimate, type Valuation } from "./best-xi/money";
import type { SlotSetting, Role } from "./best-xi/roles";
import type { XiSlot, XiCandidate } from "./best-xi/solver";
import type { SquadSlotInput, SquadCandidate } from "./squad/analysis";

/** Manager choices can remove familiar positions, never grant new ones or change their scores. */
export function eligiblePositionSlots(position: string, excluded: ReadonlySet<PositionSlot>): PositionSlot[] {
  return parsePositionSlots(position).filter((slot) => !excluded.has(slot));
}

type ExcludedFor = (player: PlayerWithGroups) => ReadonlySet<PositionSlot>;
const EMPTY: ReadonlySet<PositionSlot> = new Set();
const unrestricted: ExcludedFor = () => EMPTY;
type Basis = "current" | "potential";

/** Both automatic assignment paths use identical eligibility and cache by canonical slot/role. */
function scoreEligibleSlots<T extends { p: PlayerWithGroups }, C>(
  pool: readonly T[],
  slots: readonly SlotSetting[],
  roles: readonly Role[],
  excludedFor: ExcludedFor,
  score: (entry: T, role: Role) => C,
): { key: string; candidates: C[] }[] {
  const eligible = pool.map((entry) => ({ entry, at: new Set(eligiblePositionSlots(entry.p.raw.position, excludedFor(entry.p))) }));
  const cache = new Map<string, C[]>();
  return slots.map((setting, i) => {
    const role = roles[i];
    const key = `${setting.slot}|${role.id}`;
    let candidates = cache.get(key);
    if (!candidates) {
      candidates = eligible.filter((e) => e.at.has(setting.slot)).map(({ entry }) => score(entry, role));
      cache.set(key, candidates);
    }
    return { key, candidates };
  });
}

/** Score every eligible player on each slot's role, now and at full potential. */
export function scoreSquadSlots(
  players: readonly PlayerWithGroups[],
  slots: readonly SlotSetting[],
  roles: readonly Role[],
  basis: Basis,
  excludedFor: ExcludedFor = unrestricted,
): SquadSlotInput[] {
  return scoreEligibleSlots(players.map((p) => ({ p })), slots, roles, excludedFor, ({ p }, role): SquadCandidate => {
    const now = weightedAverage((k) => p.raw[k], role.weights, role.emphasis);
    const pa = p.potential?.attributes;
    const potential = pa ? weightedAverage((k) => pa[k], role.weights, role.emphasis) : null;
    return { id: p.raw.uniqueId, score: basis === "potential" && potential !== null ? potential : now, potential };
  });
}

type XiPoolEntry = { p: PlayerWithGroups; cost: number };

/** Keep Best XI's existing player-wide exclusion and valuation policies before slot eligibility. */
export function buildBestXiPool(
  players: readonly PlayerWithGroups[],
  settings: { excluded: readonly string[]; includeFree: boolean; valuation: Valuation },
): { eligible: XiPoolEntry[]; unavailable: number } {
  const excluded = new Set(settings.excluded);
  let unavailable = 0;
  const eligible: XiPoolEntry[] = [];
  for (const p of players) {
    if (excluded.has(p.raw.uniqueId)) continue;
    const value = parseTransferValue(p.raw.transferValueRange);
    if (value.kind === "unavailable") {
      unavailable++;
      continue;
    }
    if (value.kind === "none" && !settings.includeFree) continue;
    eligible.push({ p, cost: value.kind === "range" ? valueEstimate(value, settings.valuation) : 0 });
  }
  return { eligible, unavailable };
}

/** The same candidates go to the optimiser and its cost-range calculation in either scoring mode. */
export function scoreBestXiSlots(
  pool: readonly XiPoolEntry[],
  slots: readonly SlotSetting[],
  roles: readonly Role[],
  basis: Basis,
  excludedFor: ExcludedFor = unrestricted,
): XiSlot[] {
  return scoreEligibleSlots(pool, slots, roles, excludedFor, ({ p, cost }, role): XiCandidate => {
    const attrs = basis === "potential" ? p.potential?.attributes : undefined;
    const score = weightedAverage((k) => (attrs ? attrs[k] : p.raw[k]), role.weights, role.emphasis);
    return { id: p.raw.uniqueId, score, cost };
  });
}

/** Recruitment joins player identity only in one career; keep the unassociated SR0 workflow. */
export function recruitmentCompatible(squadCareer: string | null, scoutCareer: string | null): boolean {
  return squadCareer === scoutCareer;
}
