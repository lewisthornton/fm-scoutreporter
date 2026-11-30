import { test } from "bun:test";
import assert from "node:assert/strict";
import type { PlayerWithGroups } from "@scoutreporter/core/players";
import { playerHref, resolvePlayerSource, growthProfileSource } from "./player-source";

const player = (id: string, name: string): PlayerWithGroups => ({
  raw: { uniqueId: id, player: name },
}) as PlayerWithGroups;

test("source-specific player links preserve the cohort even when both imports share a UID", () => {
  const scouted = player("42", "Scouted player");
  const member = player("42", "Squad player");
  assert.deepEqual(resolvePlayerSource("42", [scouted], [member], "squad"), {
    kind: "found", player: member, cohort: "squad",
  });
  assert.deepEqual(resolvePlayerSource("42", [scouted], [member], "scouting"), {
    kind: "found", player: scouted, cohort: "scouting",
  });
  assert.equal(playerHref("42", "squad"), "/players/42?source=squad");
  assert.equal(playerHref("42", "scouting"), "/players/42?source=scouting");
});

test("a source-less legacy link never guesses between two datasets", () => {
  const a = player("42", "Same name");
  const b = player("42", "Same name");
  assert.equal(resolvePlayerSource("42", [a], [b]).kind, "ambiguous");
  assert.deepEqual(resolvePlayerSource("42", [], [b]), { kind: "found", player: b, cohort: "squad" });
  assert.equal(resolvePlayerSource("42", [a], [], "squad").kind, "missing");
  assert.equal(resolvePlayerSource("42", [], [b], "scouting").kind, "missing");
});

test("growth links use the report's chronologically later capture, never a tie or missing source", () => {
  const a = { id: "a", scannedAt: "2026-01-01T00:00:00Z" };
  const b = { id: "b", scannedAt: "2026-01-02T00:00:00Z" };
  assert.equal(growthProfileSource(a, b), "b");
  assert.equal(growthProfileSource(b, a), "b");
  assert.equal(growthProfileSource(a, { ...b, scannedAt: a.scannedAt }), null);
  assert.equal(growthProfileSource(a, undefined), null);
});
