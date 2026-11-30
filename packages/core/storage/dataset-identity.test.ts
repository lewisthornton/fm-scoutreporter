import { test } from "node:test";
import assert from "node:assert/strict";
import { csvHasExplicitIdentity, validatedUids, scanDatasetId, newCsvDataset, isStoredCsvDataset, compatibleCaptureUids, confirmedCareerId, legacyCsvDatasetId, encodeCsvDataset, decodeCsvDataset, localUuid, snapshotContextMatches } from "./dataset-identity";
import { isStoredPlayerRecords, type ImportSource } from "./stored-records";
import { readFileSync } from "node:fs";
import { parsePlayersCsv } from "../parser/csv-parser";

test("only an explicit unambiguous Unique ID header authorises CSV identities", () => {
  assert.equal(csvHasExplicitIdentity('Player,Unique ID,Position\nA,123,DL'), true);
  assert.equal(csvHasExplicitIdentity('Player;UID;Position\nA;123;DL'), true);
  assert.equal(csvHasExplicitIdentity('Player,Unique ID,UID\nA,123,456'), false);
  assert.equal(csvHasExplicitIdentity('Player,Name,Position\nA,123,DL'), false);
});

test("conflicting, malformed and missing UIDs never authorise persistence; names do not matter", () => {
  const players = ["123", "123", "124", "", "0", "001", "1e3", "-5", "9007199254740993"].map(uniqueId => ({ uniqueId }));
  assert.deepEqual([...validatedUids(players, true)], ["124", "9007199254740993"]);
  assert.deepEqual([...validatedUids(players, false)], []);
  assert.deepEqual([...validatedUids(players, true, true)], ["124"]);
});

test("identical CSV imports receive different local identities, snapshot identity is stable", () => {
  const a = newCsvDataset("same"), b = newCsvDataset("same");
  assert.notEqual(a.datasetId, b.datasetId);
  assert.equal(isStoredCsvDataset(a), true);
  assert.equal(isStoredCsvDataset({ ...a, version: 2 }), false);
  assert.equal(scanDatasetId({ kind: "scan", label: "First", snapshotId: "one" }), "scan:one");
  assert.equal(scanDatasetId({ kind: "scan", label: "Later", snapshotId: "one" }), "scan:one");
  assert.equal(scanDatasetId({ kind: "scan", label: "Unknown" }), null);
  assert.equal(scanDatasetId({ kind: "csv", snapshotId: "one" } as unknown as ImportSource), null);
  assert.equal(scanDatasetId({ kind: "scan", label: "Bad", snapshotId: "../one" }), null);
  assert.equal(isStoredPlayerRecords({ kind: "records", version: 1, source: { kind: "csv", label: "Bad", snapshotId: "one" }, players: [] }), false);
});

test("CSV envelope is distinguishable from legacy text, validates its version and uses exact data", () => {
  const dataset = newCsvDataset("\ufeffPlayer,Unique ID\r\nNew,123\n");
  const encoded = encodeCsvDataset(dataset);
  assert.deepEqual(decodeCsvDataset(encoded), dataset);
  assert.equal(decodeCsvDataset(dataset.csv), null);
  assert.throws(() => decodeCsvDataset(encoded.replace("csv-dataset:1", "csv-dataset:9")));
  assert.match(localUuid({ getRandomValues: crypto.getRandomValues.bind(crypto) }), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test("legacy fixed-width fallback still parses UID but cannot authorise persistence", () => {
  const csv = readFileSync(new URL("../fixtures/attribute.csv", import.meta.url), "utf8");
  const original = parsePlayersCsv(csv);
  const withoutHeader = csv.replace(/Unique ID/i, "Unknown header");
  assert.ok(original[0].uniqueId);
  assert.equal(parsePlayersCsv(withoutHeader)[0].uniqueId, original[0].uniqueId);
  assert.deepEqual([...validatedUids(parsePlayersCsv(withoutHeader), csvHasExplicitIdentity(withoutHeader))], []);
});

test("recognised Unique ID columns in all supported export locales permit valid IDs", () => {
  for (const locale of ["de", "fr", "es", "it", "da", "sv", "nb", "ko"]) {
    const csv = readFileSync(new URL(`../fixtures/${locale}/attribute-fm27-hidden.csv`, import.meta.url), "utf8");
    assert.equal(csvHasExplicitIdentity(csv), true, locale);
    assert.ok(validatedUids(parsePlayersCsv(csv), true).size > 0, locale);
  }
});

test("legacy imports have stable cohort-specific keys, unlike newly imported identical CSVs", async () => {
  const old = await legacyCsvDatasetId("same", "scouting");
  assert.equal(await legacyCsvDatasetId("same", "scouting"), old);
  assert.notEqual(await legacyCsvDatasetId("same", "squad"), old);
  assert.notEqual(newCsvDataset("same").datasetId, old);
});

test("only a confirmed capture association can apply rules, and conflicting same-capture copies are quarantined", () => {
  const a = { uniqueId: "1", player: "Same name", age: 22, position: "D (RL)" };
  const b = { ...a, uniqueId: "2" };
  const other = [{ ...a, position: "ST (C)" }, b];
  const valid = new Set(["1", "2"]);
  assert.deepEqual([...compatibleCaptureUids("scan:a", "scan:a", [a, b], other, valid, valid)], ["2"]);
  assert.deepEqual([...compatibleCaptureUids("scan:a", "scan:b", [a, b], other, valid, valid)], ["1", "2"]);
  assert.deepEqual([...compatibleCaptureUids("scan:a", "scan:a", [a, b], [a, b], valid, new Set(["2"]))], ["2"]);
  const snapshot = { careers: [{ id: "A", name: "Same" }, { id: "B", name: "Same" }], associations: new Map([["scan:a", "A"], ["scan:b", "B"], ["broken", "C"]]) };
  assert.equal(confirmedCareerId(snapshot, "scan:a"), "A");
  assert.equal(confirmedCareerId(snapshot, "scan:b"), "B");
  assert.equal(confirmedCareerId(snapshot, "scan:new"), null);
  assert.equal(confirmedCareerId(snapshot, "broken"), null);
});

test("restart only trusts durable imports that match the remembered snapshot", () => {
  const a: ImportSource = { kind: "scan", label: "A", snapshotId: "a", myClub: "Club" };
  const b: ImportSource = { ...a, label: "B", snapshotId: "b" };
  assert.equal(snapshotContextMatches("b", b, b, b), true);
  assert.equal(snapshotContextMatches("b", b, a, b), false);
  assert.equal(snapshotContextMatches("b", a, b, b), false);
  assert.equal(snapshotContextMatches("b", b, b, a), false);
  assert.equal(snapshotContextMatches("b", { ...b, myClub: null }, null, b), true);
  assert.equal(snapshotContextMatches("b", { ...b, myClub: null }, a, b), false);
});
