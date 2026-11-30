import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { eligiblePositionSlots, scoreSquadSlots, buildBestXiPool, scoreBestXiSlots, recruitmentCompatible, resolveRecommendationPolicy, playerPositionRule, candidateExclusions } from "./position-eligibility";
import { validatedUids, compatibleCaptureUids } from "./storage/dataset-identity";
import type { CareerSnapshot } from "./storage/career-store";
import type { PositionSlot } from "./position-slots";
import { analyseSquad, findUpgrades } from "./squad/analysis";
import { solveBestXi, xiCostRange } from "./best-xi/solver";
import { slotSetting, resolveRole } from "./best-xi/roles";
import { parsePlayersCsv } from "./parser/csv-parser";
import { groupPlayerAttributes } from "./parser/attribute-grouper";
import { ALL_ATTRIBUTE_KEYS } from "./attribute-keys";
import { bestFm27Role } from "./fm27/benchmarks";
import { DEFAULT_CA_MODEL } from "./fm27/potential";
import { gradeFor } from "./grades";
import type { PlayerWithGroups } from "./players";

const sample = parsePlayersCsv(readFileSync(new URL("./fixtures/attribute-fm27-hidden.csv", import.meta.url), "utf8"))[0];

function player(id: string, position: string, score: number, potential = score, cost = 100): PlayerWithGroups {
  const raw = { ...sample, player: `Fixture ${id}`, uniqueId: id, position, age: 25, transferValueRange: `€${cost}` };
  for (const key of ALL_ATTRIBUTE_KEYS) raw[key] = score;
  return {
    raw,
    grouped: groupPlayerAttributes(raw),
    potential: {
      ca: 110, pa: 140, model: DEFAULT_CA_MODEL, groups: [], predictedCa: 110, capped: false,
      attributes: Object.fromEntries(ALL_ATTRIBUTE_KEYS.map((key) => [key, potential])) as NonNullable<PlayerWithGroups["potential"]>["attributes"],
    },
  };
}

const none = new Set<PositionSlot>();
const rules = (map: Record<string, PositionSlot[]>) => (p: PlayerWithGroups) => new Set(map[p.raw.uniqueId] ?? []);

const saved: CareerSnapshot = { careers: [{ id: "A", name: "A" }, { id: "B", name: "B" }], selectedId: "A", associations: new Map([["a", "A"], ["b", "B"]]), restrictions: new Map([["A", new Map([["1", new Set<PositionSlot>(["DR"]) ]])]]), invalidRecords: false };

test("unverifiable store blocks recommendations even if association or restriction was omitted", () => {
  const players = [player("1", "D (RL)", 16)];
  const valid = validatedUids(players.map(p => p.raw), true);
  for (const snapshot of [{ ...saved, invalidRecords: true, restrictions: new Map() }, { ...saved, invalidRecords: true, associations: new Map() }]) {
    const policy = resolveRecommendationPolicy(snapshot, "a", players, valid);
    assert.deepEqual(policy, { kind: "blocked", reason: "invalidRecords" });
    assert.equal(candidateExclusions(policy, "1"), null);
  }
});

test("duplicate, missing and conflicting capture identity pause only the affected associated cohort", () => {
  const original = [player("1", "D (RL)", 16), player("2", "D (C)", 15)];
  const normal = validatedUids(original.map(p => p.raw), true);
  for (const players of [[...original, player("1", "D (RL)", 19)], [...original, player("", "D (R)", 19)], [...original, player("bad", "DC", 19)]]) {
    const valid = validatedUids(players.map(p => p.raw), true);
    const policy = resolveRecommendationPolicy(saved, "a", players, valid);
    assert.deepEqual(policy, { kind: "blocked", reason: "ambiguousIdentity" });
    assert.equal(playerPositionRule(policy, "1").kind, "unresolved");
    assert.equal(resolveRecommendationPolicy(saved, "b", original, normal).kind, "associated");
    assert.equal(playerPositionRule(resolveRecommendationPolicy(saved, "fresh", players, valid), "1").kind, "unassociated");
  }
  const other = [player("1", "D (R)", 16), original[1]];
  for (const [a,b] of [[original,other],[other,original]]) {
    const valid = compatibleCaptureUids("a", "a", a.map(p=>p.raw), b.map(p=>p.raw), normal, normal);
    assert.deepEqual(resolveRecommendationPolicy(saved,"a",a,valid), { kind:"blocked",reason:"ambiguousIdentity" });
  }
  const restored = resolveRecommendationPolicy(saved,"a",original,normal);
  assert.deepEqual(playerPositionRule(restored,"1"),{kind:"validated",excluded:new Set(["DR"])});
  assert.deepEqual(playerPositionRule(restored,"2"),{kind:"validated",excluded:none});
  assert.deepEqual(playerPositionRule(resolveRecommendationPolicy({...saved,restrictions:new Map()},"a",original,normal),"1"),{kind:"validated",excluded:none});
  assert.deepEqual(playerPositionRule(resolveRecommendationPolicy(saved,"b",original,normal),"1"),{kind:"validated",excluded:none});
});

test("unresolved policy cannot supply any candidate to either score builder, repeated slots or upgrades", () => {
  const players = [player("1","D (RL), D (C)",16,19),player("1","D (C)",19),player("2","D (C)",15)];
  const slots = [slotSetting("DR"),slotSetting("DCL"),slotSetting("DCR")];
  const roles = slots.map(s=>resolveRole(s,[]));
  const policy = resolveRecommendationPolicy(saved,"a",players,validatedUids(players.map(p=>p.raw),true));
  const exclusions = (p:PlayerWithGroups)=>candidateExclusions(policy,p.raw.uniqueId);
  const pool = buildBestXiPool(players,{excluded:[],includeFree:true,valuation:"mid"});
  for(const basis of ["current","potential"] as const){
    const squad=scoreSquadSlots(players,slots,roles,basis,exclusions);
    assert.ok(squad.every(s=>!s.candidates.length));
    const xi=scoreBestXiSlots(pool.eligible,slots,roles,basis,exclusions);
    assert.ok(xi.every(s=>!s.candidates.length));
    assert.equal(xiCostRange(xi),null);
    assert.equal(solveBestXi(xi,{maxBudget:1000}).status,"infeasible");
    const vacant=analyseSquad({slots:squad,players:[]});
    assert.ok(findUpgrades(vacant,squad).every(u=>!u.candidates.length));
  }
});

test("a side exclusion removes only existing familiarity, and removing it restores the original slots", () => {
  const position = "D (RL)";
  assert.deepEqual(eligiblePositionSlots(position, none), ["DL", "DR"]);
  assert.deepEqual(eligiblePositionSlots(position, new Set(["DR", "ST"])), ["DL"]);
  assert.deepEqual(eligiblePositionSlots(position, new Set(["DL", "DR"])), []);
  assert.deepEqual(eligiblePositionSlots(position, new Set(["DL"])), ["DR"]);
  assert.equal(position, "D (RL)");
});

test("squad restrictions affect both XIs, depth, alternatives, rest, findings and recruitment thresholds without changing scores", () => {
  const players = [player("1", "D (RL)", 16), player("2", "D (R)", 14), player("3", "D (R)", 12), player("4", "D (L)", 13), player("5", "D (L)", 10), player("6", "D (R)", 11)];
  const scouting = [player("7", "D (R)", 15), player("8", "D (RL)", 17)];
  const slots = [slotSetting("DR"), slotSetting("DL")];
  const roles = slots.map((s) => resolveRole(s, []));
  const inputPlayers = players.map((p) => ({ id: p.raw.uniqueId, age: p.raw.age, pickedToStart: p.raw.uniqueId === "1", pickedAt: "DR" as const }));
  const snapshot = structuredClone(players);
  const benchmark = bestFm27Role((k) => players[0].raw[k], false);
  const grade = gradeFor(benchmark.score);
  const baselineSlots = scoreSquadSlots(players, slots, roles, "current");
  const baseline = analyseSquad({ slots: baselineSlots, players: inputPlayers, slotPositions: ["DR", "DL"] });
  assert.equal(baseline.slots[0].starter?.id, "2");
  assert.equal(baseline.slots[1].starter?.id, "1");
  const restricted = analyseSquad({
    slots: scoreSquadSlots(players, slots, roles, "current", rules({ "1": ["DR", "DL"], "2": ["DR"], "6": ["DR"] })),
    players: inputPlayers, slotPositions: ["DR", "DL"], teamSheetSlots: baselineSlots,
  });
  assert.deepEqual(restricted.slots.map((s) => s.starter?.id), ["3", "4"]);
  assert.deepEqual(restricted.slots.map((s) => s.backup?.id), [undefined, "5"]);
  assert.deepEqual(restricted.slots.map((s) => s.natural), [1, 2]);
  assert.deepEqual(restricted.slots[0].others, []);
  assert.ok(restricted.findings.some((f) => f.kind === "no-cover" && f.index === 0));
  assert.deepEqual(restricted.rest.find((m) => m.id === "1"), { id: "1", age: 25, index: null, score: null, potential: null, gap: null, status: "no-fit" });
  const dropped = restricted.selection?.changes.find((c) => c.out?.id === "1");
  assert.equal(dropped?.out?.pickedAt, "DR");
  assert.equal(dropped?.out?.score, 16, "observed team's unrestricted score is retained");
  const scoutSlots = scoreSquadSlots(scouting, slots, roles, "current", rules({ "8": ["DR"] }));
  assert.deepEqual(findUpgrades(baseline, scoutSlots)[0].candidates.map((p) => p.id), ["7"]);
  assert.deepEqual(findUpgrades(restricted, scoutSlots)[0].candidates.map((p) => p.id), ["7"]);
  // At the newly vacant DR, even a lower-scoring but eligible target becomes an upgrade.
  const vacant = analyseSquad({ slots: scoreSquadSlots(players, slots, roles, "current", rules({ "1": ["DR"], "2": ["DR"], "3": ["DR"], "6": ["DR"] })), players: inputPlayers });
  assert.equal(vacant.slots[0].starter, null);
  assert.deepEqual(findUpgrades(vacant, scoreSquadSlots([player("9", "D (R)", 10)], slots, roles, "current"))[0].candidates.map((p) => p.id), ["9"]);
  // A target between the two incumbents must newly qualify after the restriction.
  const marginalScout = scoreSquadSlots([player("10", "D (R)", 13)], slots, roles, "current");
  assert.deepEqual(findUpgrades(baseline, marginalScout)[0].candidates, []);
  assert.deepEqual(findUpgrades(restricted, marginalScout)[0].candidates.map((p) => p.id), ["10"]);
  assert.deepEqual(players, snapshot);
  assert.deepEqual(bestFm27Role((k) => players[0].raw[k], false), benchmark);
  assert.deepEqual(gradeFor(benchmark.score), grade);
  assert.deepEqual(analyseSquad({ slots: scoreSquadSlots(players, slots, roles, "current", rules({})), players: inputPlayers, slotPositions: ["DR", "DL"] }), baseline);
});

test("repeated DCs stay vacant when excluded; both XI score bases and budgets reject slot infeasibility", () => {
  const players = [player("1", "D (C)", 16, 18, 100), player("2", "D (C)", 14, 19, 200), player("3", "D (C)", 11, 15, 300)];
  const slots = [slotSetting("DCL"), slotSetting("DCR")];
  const roles = slots.map((s) => resolveRole(s, []));
  const exclusions = rules({ "2": ["DC"], "3": ["DC"] });
  const pool = buildBestXiPool(players, { excluded: [], includeFree: true, valuation: "mid" });
  for (const basis of ["current", "potential"] as const) {
    const squad = scoreSquadSlots(players, slots, roles, basis, exclusions);
    assert.deepEqual(squad[0], squad[1]);
    const analysis = analyseSquad({ slots: squad, players: players.map((p) => ({ id: p.raw.uniqueId, age: p.raw.age })), potentialBasis: basis === "potential" });
    assert.equal(analysis.firstXi.filled, 1);
    assert.equal(analysis.secondXi.filled, 0);
    assert.equal(analysis.slots.filter((s) => s.starter === null).length, 1);
    assert.equal(analysis.slots.find((s) => s.starter)?.starter?.id, "1");
    const xi = scoreBestXiSlots(pool.eligible, slots, roles, basis, exclusions);
    assert.deepEqual(xi[0], xi[1]);
    assert.equal(xiCostRange(xi), null);
    for (const budget of [{}, { minBudget: 1, maxBudget: 1000 }]) {
      const result = solveBestXi(xi, budget);
      assert.equal(result.status, "infeasible");
      assert.ok(result.status === "infeasible" && result.reason === "slots" && result.unfilled.length === 1);
    }
  }
});

test("Best XI combines player-wide and position exclusions, preserves cost ranges and restores original optimisation", () => {
  const players = [player("1", "D (RL)", 16, 19, 100), player("2", "D (R)", 14, 16, 200), player("3", "D (L)", 13, 14, 300), player("4", "D (R)", 12, 20, 50)];
  const slots = [slotSetting("DR"), slotSetting("DL")];
  const roles = slots.map((s) => resolveRole(s, []));
  const pool = buildBestXiPool(players, { excluded: ["4"], includeFree: true, valuation: "mid" });
  for (const basis of ["current", "potential"] as const) {
    const baseline = scoreBestXiSlots(pool.eligible, slots, roles, basis);
    assert.deepEqual(baseline.map((s) => s.candidates.map((c) => c.id)), [["1", "2"], ["1", "3"]]);
    assert.deepEqual(xiCostRange(baseline), { min: 300, max: 500 });
    const restricted = scoreBestXiSlots(pool.eligible, slots, roles, basis, rules({ "1": ["DL"] }));
    assert.deepEqual(restricted.map((s) => s.candidates.map((c) => c.id)), [["1", "2"], ["3"]]);
    assert.deepEqual(xiCostRange(restricted), { min: 400, max: 500 });
    const result = solveBestXi(restricted);
    assert.ok(result.status === "ok");
    assert.deepEqual(result.picks.map((c) => c.id), ["1", "3"]);
    assert.equal(new Set(result.picks.map((c) => c.id)).size, 2);
    assert.equal(result.picks[0].score, basis === "current" ? 16 : 19);
    const budgeted = solveBestXi(restricted, { maxBudget: 400 });
    assert.deepEqual(budgeted, result);
    const impossible = solveBestXi(restricted, { maxBudget: 350 });
    assert.ok(impossible.status === "infeasible" && impossible.reason === "budget");
    assert.deepEqual(scoreBestXiSlots(pool.eligible, slots, roles, basis, rules({})), baseline);
    assert.deepEqual(solveBestXi(scoreBestXiSlots(pool.eligible, slots, roles, basis, rules({}))), solveBestXi(baseline));
  }
});

test("only matching career associations or the legacy two-unassociated baseline permit UID-based recruitment comparison", () => {
  assert.equal(recruitmentCompatible("A", "A"), true);
  assert.equal(recruitmentCompatible(null, null), true);
  assert.equal(recruitmentCompatible("A", "B"), false);
  assert.equal(recruitmentCompatible(null, "A"), false);
  assert.equal(recruitmentCompatible("A", null), false);
});
