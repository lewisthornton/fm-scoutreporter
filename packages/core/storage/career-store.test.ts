import test, { afterEach, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import {
  associateDataset,
  clearPositionRestrictions,
  createCareer,
  readCareerSnapshot,
  renameCareer,
  selectCareer,
  setPositionRestriction,
  subscribeCareers,
} from "./career-store";
import type { PositionSlot } from "../position-slots";

const originalIndexedDb = Object.getOwnPropertyDescriptor(globalThis, "indexedDB");
const originalKeyRange = Object.getOwnPropertyDescriptor(globalThis, "IDBKeyRange");

beforeEach(() => {
  Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: new IDBFactory() });
  Object.defineProperty(globalThis, "IDBKeyRange", { configurable: true, value: IDBKeyRange });
});

afterEach(() => {
  if (originalIndexedDb) Object.defineProperty(globalThis, "indexedDB", originalIndexedDb);
  else Reflect.deleteProperty(globalThis, "indexedDB");
  if (originalKeyRange) Object.defineProperty(globalThis, "IDBKeyRange", originalKeyRange);
  else Reflect.deleteProperty(globalThis, "IDBKeyRange");
});

function openTestDb(version = 1): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("scoutreporter-careers", version);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Inject records as a different app version or corrupted profile would have persisted them. */
async function writeInvalidRecords(entries: [IDBValidKey, unknown][]) {
  const db = await openTestDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("records", "readwrite");
      const store = tx.objectStore("records");
      for (const [key, value] of entries) store.put(value, key);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

test("empty persistence is safe, and career IDs, selection, rename and association survive subsequent reads", async () => {
  const empty = await readCareerSnapshot();
  assert.deepEqual(empty.careers, []);
  assert.equal(empty.selectedId, null);
  assert.equal(empty.invalidRecords, false);

  const a = await createCareer("Career A");
  const b = await createCareer("Career A");
  assert.ok(a.id && b.id && a.id !== b.id);
  await renameCareer(a.id, "Renamed");
  await selectCareer(b.id);
  await associateDataset("scan-first", a.id);
  const state = await readCareerSnapshot();
  assert.deepEqual(state.careers.find((career) => career.id === a.id), { id: a.id, name: "Renamed" });
  assert.deepEqual(state.careers.find((career) => career.id === b.id), b);
  assert.equal(state.selectedId, b.id);
  assert.equal(state.associations.get("scan-first"), a.id);
  assert.equal(state.associations.has("scan-next"), false);
});

test("restores dormant exact-UID restrictions only for the same career, including later confirmed scans", async () => {
  const a = await createCareer("Career A");
  const b = await createCareer("Career B");
  const uid = "9007199254740993";
  await associateDataset("early", a.id);
  await setPositionRestriction(a.id, uid, "DR", true);
  await setPositionRestriction(a.id, "9007199254740992", "DL", true);
  await associateDataset("later", a.id);
  await associateDataset("other-career", b.id);
  const state = await readCareerSnapshot();
  const restored = (dataset: string) => state.restrictions.get(state.associations.get(dataset) ?? "")?.get(uid);
  assert.deepEqual(restored("early"), new Set(["DR"]));
  assert.deepEqual(restored("later"), new Set(["DR"]));
  assert.equal(restored("other-career"), undefined);
  assert.equal(restored("unassociated"), undefined);
  assert.deepEqual(state.restrictions.get(a.id)?.get("9007199254740992"), new Set(["DL"]));
});

test("confirmed associations are immutable even when two views try to associate the same dataset concurrently", async () => {
  const a = await createCareer("Career A");
  const b = await createCareer("Career B");
  const outcomes = await Promise.allSettled([associateDataset("scan", a.id), associateDataset("scan", b.id)]);
  assert.equal(outcomes.filter((outcome) => outcome.status === "fulfilled").length, 1);
  const winner = (await readCareerSnapshot()).associations.get("scan");
  assert.ok(winner === a.id || winner === b.id);
  await associateDataset("scan", winner);
  await assert.rejects(associateDataset("scan", winner === a.id ? b.id : a.id));
  assert.equal((await readCareerSnapshot()).associations.get("scan"), winner);
});

test("overlapping per-position updates do not lose unrelated rules", async () => {
  const a = await createCareer("Career A");
  const b = await createCareer("Career B");
  await setPositionRestriction(a.id, "1", "DL", true);
  await Promise.all([
    setPositionRestriction(a.id, "1", "DL", false),
    setPositionRestriction(a.id, "1", "DR", true),
    setPositionRestriction(a.id, "1", "DC", true),
    setPositionRestriction(a.id, "2", "ST", true),
    setPositionRestriction(b.id, "1", "GK", true),
  ]);
  const state = await readCareerSnapshot();
  assert.deepEqual(state.restrictions.get(a.id)?.get("1"), new Set(["DR", "DC"]));
  assert.deepEqual(state.restrictions.get(a.id)?.get("2"), new Set(["ST"]));
  assert.deepEqual(state.restrictions.get(b.id)?.get("1"), new Set(["GK"]));
  await Promise.all([clearPositionRestrictions(a.id, "1"), setPositionRestriction(a.id, "2", "AMC", true)]);
  const cleared = await readCareerSnapshot();
  assert.equal(cleared.restrictions.get(a.id)?.has("1"), false);
  assert.deepEqual(cleared.restrictions.get(a.id)?.get("2"), new Set(["ST", "AMC"]));
  assert.deepEqual(cleared.restrictions.get(b.id)?.get("1"), new Set(["GK"]));
});

test("invalid UIDs and positions cannot be written", async () => {
  const career = await createCareer("Career");
  for (const uid of ["", "0", "-1", "001", "1.0", "1e4", " 1", "1\n", "1a"]) {
    await assert.rejects(setPositionRestriction(career.id, uid, "DR", true));
    await assert.rejects(clearPositionRestrictions(career.id, uid));
  }
  for (const slot of ["D (R)", "constructor", "toString", "dr", ""]) {
    await assert.rejects(setPositionRestriction(career.id, "1", slot as PositionSlot, true));
  }
  assert.equal((await readCareerSnapshot()).restrictions.size, 0);
});

test("rejects writes to unknown careers and invalid names", async () => {
  await assert.rejects(createCareer(" "));
  const career = await createCareer("Career");
  await assert.rejects(renameCareer(career.id, ""));
  await assert.rejects(renameCareer("unknown", "Career"));
  await assert.rejects(selectCareer("unknown"));
  await assert.rejects(associateDataset("scan", "unknown"));
  await assert.rejects(associateDataset("", career.id));
  await assert.rejects(setPositionRestriction("unknown", "1", "DR", true));
  await assert.rejects(clearPositionRestrictions("unknown", "1"));
});

test("storage unavailable is an explicit failure, never a successful transient save", async () => {
  const career = await createCareer("Career");
  Reflect.deleteProperty(globalThis, "indexedDB");
  await assert.rejects(readCareerSnapshot());
  await assert.rejects(createCareer("Unsaved"));
  await assert.rejects(setPositionRestriction(career.id, "1", "DR", true));
});

test("an incompatible database version is surfaced instead of falling back or silently resetting data", async () => {
  const career = await createCareer("Career");
  (await openTestDb(2)).close();
  await assert.rejects(readCareerSnapshot());
  await assert.rejects(setPositionRestriction(career.id, "1", "DR", true));
});

test("versioned persisted records are validated and unrelated valid rules remain readable", async () => {
  const career = await createCareer("Career");
  await setPositionRestriction(career.id, "1", "DL", true);
  await writeInvalidRecords([
    [["restriction", career.id, "1", "DR"], { version: 99, careerId: career.id, uid: "1", slot: "DR" }],
    [["restriction", career.id, "3", "DR"], { version: 1, careerId: career.id, uid: "2", slot: "DR" }],
    [["association", "dangling"], { version: 1, datasetId: "dangling", careerId: "missing" }],
    [["selection"], { version: 1, careerId: "missing" }],
  ]);
  const state = await readCareerSnapshot();
  assert.equal(state.invalidRecords, true);
  assert.deepEqual(state.restrictions.get(career.id)?.get("1"), new Set(["DL"]));
  assert.equal(state.restrictions.get(career.id)?.has("2"), false);
  assert.equal(state.restrictions.get(career.id)?.has("3"), false);
  assert.equal(state.associations.has("dangling"), false);
  assert.equal(state.selectedId, null);
  await assert.rejects(clearPositionRestrictions(career.id, "1"));
  assert.deepEqual((await readCareerSnapshot()).restrictions.get(career.id)?.get("1"), new Set(["DL"]));
});

test("clearing a player's rules rolls back if that player's persisted key is malformed", async () => {
  const career = await createCareer("Career");
  await setPositionRestriction(career.id, "1", "DR", true);
  await writeInvalidRecords([[["restriction", career.id, "1", ["DL"]], { version: 1, careerId: career.id, uid: "1", slot: "DL" }]]);
  await assert.rejects(clearPositionRestrictions(career.id, "1"));
  assert.deepEqual((await readCareerSnapshot()).restrictions.get(career.id)?.get("1"), new Set(["DR"]));
});

test("integrity failure blocks writes without altering valid restrictions or associations", async () => {
  const career = await createCareer("Career");
  await associateDataset("valid", career.id);
  await setPositionRestriction(career.id, "1", "DR", true);
  await writeInvalidRecords([[["association", "broken"], { version: 99, datasetId: "broken", careerId: career.id }]]);
  await assert.rejects(setPositionRestriction(career.id, "1", "DR", false));
  await assert.rejects(clearPositionRestrictions(career.id, "1"));
  await assert.rejects(associateDataset("new", career.id));
  await assert.rejects(renameCareer(career.id, "Renamed"));
  const snapshot = await readCareerSnapshot();
  assert.equal(snapshot.invalidRecords, true);
  assert.deepEqual(snapshot.restrictions.get(career.id)?.get("1"), new Set(["DR"]));
  assert.equal(snapshot.associations.get("valid"), career.id);
  assert.equal(snapshot.associations.has("new"), false);
  assert.equal(snapshot.careers[0].name, "Career");
});

test("committed writes notify same-view subscribers, but rejected writes do not", async () => {
  let count = 0;
  const unsubscribe = subscribeCareers(() => { count++; });
  try {
    const career = await createCareer("Career");
    assert.equal(count, 1);
    await assert.rejects(setPositionRestriction(career.id, "0", "DR", true));
    assert.equal(count, 1);
    await setPositionRestriction(career.id, "1", "DR", true);
    assert.equal(count, 2);
  } finally {
    unsubscribe();
  }
  await createCareer("No longer subscribed");
  assert.equal(count, 2);
});

test("successful commits broadcast to other tabs and external broadcasts refresh local subscribers", async () => {
  const tab = new BroadcastChannel("scoutreporter-careers");
  const started = new Promise<unknown>((resolve) => { tab.onmessage = (event) => resolve(event.data); });
  let unsubscribe: (() => void) | undefined;
  try {
    const career = await createCareer("Career");
    assert.ok(await started);
    const refreshed = new Promise<void>((resolve) => { unsubscribe = subscribeCareers(resolve); });
    tab.postMessage({ type: "changed" });
    await refreshed;
    assert.deepEqual((await readCareerSnapshot()).careers, [career]);
  } finally {
    unsubscribe?.();
    tab.close();
  }
});
