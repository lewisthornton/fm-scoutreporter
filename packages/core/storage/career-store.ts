/**
 * Local career workspaces and manual position rules. This database is deliberately separate from
 * replaceable imports. Each career, selection, association and position rule has its own key;
 * conflicting writes and player-wide clears are ordered by IndexedDB read/write transactions.
 * Unlike import storage, this store never falls back to transient storage or swallows failures.
 */
import { SLOT_XY, type PositionSlot } from "../position-slots";
import { localUuid } from "./dataset-identity";

export type Career = { id: string; name: string };
export type CareerSnapshot = {
  careers: Career[];
  selectedId: string | null;
  associations: ReadonlyMap<string, string>;
  restrictions: ReadonlyMap<string, ReadonlyMap<string, ReadonlySet<PositionSlot>>>;
  invalidRecords: boolean;
};

const DB_NAME = "scoutreporter-careers";
const DB_VERSION = 1;
const STORE = "records";
const VERSION = 1;
const CHANNEL = "scoutreporter-careers";

type RecordKey = string[];
type StoredRecord = { version: number } & Record<string, unknown>;
type Entry = { key: IDBValidKey; value: unknown };

const careerKey = (id: string): RecordKey => ["career", id];
const associationKey = (datasetId: string): RecordKey => ["association", datasetId];
const selectionKey: RecordKey = ["selection"];
const restrictionKey = (careerId: string, uid: string, slot: PositionSlot): RecordKey => ["restriction", careerId, uid, slot];

function isId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value === value.trim();
}

function isUid(value: unknown): value is string {
  // Never round through Number: FM IDs from different records must remain distinct strings.
  return isId(value) && /^[1-9][0-9]*$/.test(value);
}

function isSlot(value: unknown): value is PositionSlot {
  return typeof value === "string" && Object.hasOwn(SLOT_XY, value);
}

function isRecord(value: unknown): value is StoredRecord {
  return typeof value === "object" && value !== null && (value as StoredRecord).version === VERSION;
}

function validCareer(value: unknown, id: string): value is StoredRecord & Career {
  return isRecord(value) && value.id === id && isId(id) && isId(value.name);
}

function validAssociation(value: unknown, datasetId: string): value is StoredRecord & { datasetId: string; careerId: string } {
  return isRecord(value) && value.datasetId === datasetId && isId(datasetId) && isId(value.careerId);
}

function validRestriction(value: unknown, careerId: string, uid: string, slot: string): value is StoredRecord & { careerId: string; uid: string; slot: PositionSlot } {
  return isRecord(value) && isId(careerId) && value.careerId === careerId && isUid(uid) && value.uid === uid && isSlot(slot) && value.slot === slot;
}

function requireId(id: unknown): asserts id is string {
  if (!isId(id)) throw new Error("Invalid career or dataset identifier");
}

function requireUid(uid: unknown): asserts uid is string {
  if (!isUid(uid)) throw new Error("Invalid player Unique ID");
}

function careerName(name: string): string {
  const trimmed = typeof name === "string" ? name.trim() : "";
  if (!trimmed) throw new Error("Invalid career name");
  return trimmed;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") throw new Error("Career storage is unavailable");
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    let blocked = false;
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => {
      const db = req.result;
      if (blocked) db.close();
      else {
        db.onversionchange = () => db.close();
        resolve(db);
      }
    };
    req.onerror = () => reject(req.error ?? new Error("Career storage could not be opened"));
    req.onblocked = () => {
      blocked = true;
      reject(new Error("Career storage upgrade is blocked"));
    };
  });
}

/** Queue dependent requests in their success handlers while the transaction is still active. */
type OnRequest = <T>(req: IDBRequest<T>, fn: (result: T) => void) => void;

async function transaction<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore, onRequest: OnRequest, result: (value: T) => void) => void,
): Promise<T> {
  const db = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      let value: T;
      let failure: unknown;
      const fail = (error: unknown) => {
        failure = error;
        try { tx.abort(); } catch { reject(error); }
      };
      tx.oncomplete = () => resolve(value);
      tx.onabort = () => reject(failure ?? tx.error ?? new Error("Career storage transaction aborted"));
      // An unhandled request error aborts its transaction automatically. Never resolve on an
      // individual request's success since a later request or the actual commit may still fail.
      const onRequest: OnRequest = (req, callback) => {
        req.onsuccess = () => {
          try { callback(req.result); } catch (error) { fail(error); }
        };
      };
      try {
        const store = tx.objectStore(STORE);
        const run = () => fn(store, onRequest, (result) => { value = result; });
        // Check integrity in the same serialized write transaction, before any mutation. A
        // corrupt record may conceal an association or restriction even for another career.
        if (mode === "readwrite") readEntries(store, onRequest, entries => {
          if (snapshotFromEntries(entries).invalidRecords) throw new Error("Career storage integrity cannot be established");
          run();
        });
        else run();
      }
      catch (error) { fail(error); }
    });
  } finally {
    db.close();
  }
}

function requireCareer(store: IDBObjectStore, onRequest: OnRequest, id: string, fn: (career: Career) => void) {
  onRequest(store.openCursor(careerKey(id)), (cursor) => {
    if (!cursor || !validCareer(cursor.value, id)) throw new Error("Career is missing or invalid");
    fn({ id, name: cursor.value.name });
  });
}

function readEntries(store: IDBObjectStore, onRequest: OnRequest, finish: (entries: Entry[]) => void) {
  const entries: Entry[] = [];
  onRequest(store.openCursor(), (cursor) => {
    if (cursor) {
      entries.push({ key: cursor.key, value: cursor.value });
      cursor.continue();
    } else finish(entries);
  });
}

export async function readCareerSnapshot(): Promise<CareerSnapshot> {
  return snapshotFromEntries(await transaction<Entry[]>("readonly", readEntries));
}

function snapshotFromEntries(entries: readonly Entry[]): CareerSnapshot {
  const careers: Career[] = [];
  let selectedId: string | null = null;
  let invalidRecords = false;
  const associations = new Map<string, string>();
  const restrictions = new Map<string, Map<string, Set<PositionSlot>>>();
  // Read valid careers first so dangling selection, association and rule records cannot be used.
  const careerIds = new Set<string>();
  for (const { key, value } of entries) {
    if (Array.isArray(key) && key[0] === "career") {
      if (key.length === 2 && typeof key[1] === "string" && validCareer(value, key[1])) {
        careers.push({ id: value.id, name: value.name });
        careerIds.add(value.id);
      } else invalidRecords = true;
    }
  }
  for (const { key, value } of entries) {
    if (!Array.isArray(key) || !key.every((part) => typeof part === "string")) {
      invalidRecords = true;
      continue;
    }
    if (key[0] === "career") continue;
    if (key[0] === "selection" && key.length === 1 && isRecord(value) && isId(value.careerId) && careerIds.has(value.careerId)) {
      selectedId = value.careerId;
    } else if (key[0] === "association" && key.length === 2 && validAssociation(value, key[1]) && careerIds.has(value.careerId)) {
      associations.set(value.datasetId, value.careerId);
    } else if (key[0] === "restriction" && key.length === 4 && validRestriction(value, key[1], key[2], key[3]) && careerIds.has(value.careerId)) {
      let players = restrictions.get(value.careerId);
      if (!players) restrictions.set(value.careerId, players = new Map());
      let positions = players.get(value.uid);
      if (!positions) players.set(value.uid, positions = new Set());
      positions.add(value.slot);
    } else invalidRecords = true;
  }
  return { careers, selectedId, associations, restrictions, invalidRecords };
}

export async function createCareer(name: string): Promise<Career> {
  const career: Career = { id: localUuid(), name: careerName(name) };
  await transaction<void>("readwrite", (store) => { store.add({ version: VERSION, ...career }, careerKey(career.id)); });
  announce();
  return career;
}

export async function renameCareer(id: string, name: string): Promise<void> {
  requireId(id);
  const renamed = careerName(name);
  await transaction<void>("readwrite", (store, onRequest) => {
    requireCareer(store, onRequest, id, () => { store.put({ version: VERSION, id, name: renamed }, careerKey(id)); });
  });
  announce();
}

export async function selectCareer(id: string): Promise<void> {
  requireId(id);
  await transaction<void>("readwrite", (store, onRequest) => {
    requireCareer(store, onRequest, id, () => { store.put({ version: VERSION, careerId: id }, selectionKey); });
  });
  announce();
}

export async function associateDataset(datasetId: string, careerId: string): Promise<void> {
  requireId(datasetId);
  requireId(careerId);
  await transaction<void>("readwrite", (store, onRequest) => {
    requireCareer(store, onRequest, careerId, () => {
      const key = associationKey(datasetId);
      onRequest(store.openCursor(key), (cursor) => {
        if (!cursor) store.add({ version: VERSION, datasetId, careerId }, key);
        else if (!validAssociation(cursor.value, datasetId) || cursor.value.careerId !== careerId) {
          throw new Error("Dataset already has a different or invalid confirmed career association");
        }
      });
    });
  });
  announce();
}

export async function setPositionRestriction(careerId: string, uid: string, slot: PositionSlot, excluded: boolean): Promise<void> {
  requireId(careerId);
  requireUid(uid);
  if (!isSlot(slot) || typeof excluded !== "boolean") throw new Error("Invalid position restriction");
  await transaction<void>("readwrite", (store, onRequest) => {
    requireCareer(store, onRequest, careerId, () => {
      const key = restrictionKey(careerId, uid, slot);
      onRequest(store.openCursor(key), (cursor) => {
        if (cursor && !validRestriction(cursor.value, careerId, uid, slot)) throw new Error("Stored position restriction is invalid");
        if (excluded) store.put({ version: VERSION, careerId, uid, slot }, key);
        else if (cursor) cursor.delete();
      });
    });
  });
  announce();
}

export async function clearPositionRestrictions(careerId: string, uid: string): Promise<void> {
  requireId(careerId);
  requireUid(uid);
  await transaction<void>("readwrite", (store, onRequest) => {
    requireCareer(store, onRequest, careerId, () => {
      // The prefix bounds all rules for just this player in this career. A concurrent add/remove
      // is serialized with the entire clear transaction, rather than a stale snapshot of slots.
      const prefix = ["restriction", careerId, uid];
      // A lower bound also catches malformed nested-array suffixes; stop at the first key
      // outside the prefix. Using an empty array as an upper sentinel misses such records.
      const range = IDBKeyRange.lowerBound(prefix);
      onRequest(store.openCursor(range), (cursor) => {
        if (!cursor) return;
        const key = cursor.key;
        if (!Array.isArray(key) || prefix.some((part, i) => key[i] !== part)) return;
        if (!Array.isArray(key) || key.length !== 4 || typeof key[3] !== "string" || !validRestriction(cursor.value, careerId, uid, key[3])) {
          throw new Error("Stored position restriction is invalid");
        }
        cursor.delete();
        cursor.continue();
      });
    });
  });
  announce();
}

const listeners = new Set<() => void>();
let channel: BroadcastChannel | null = null;

function notifyListeners() {
  for (const listener of [...listeners]) {
    try { listener(); } catch { /* One view must not stop others or invalidate a committed write. */ }
  }
}

function announce() {
  notifyListeners();
  try {
    const sender = channel ?? new BroadcastChannel(CHANNEL);
    try { sender.postMessage({ type: "changed" }); }
    finally { if (sender !== channel) sender.close(); }
  } catch { /* Broadcast support is optional; the local transaction has already committed. */ }
}

/** Subscribe to successful local changes and committed writes announced by other app tabs. */
export function subscribeCareers(listener: () => void): () => void {
  listeners.add(listener);
  if (!channel) {
    try {
      channel = new BroadcastChannel(CHANNEL);
      channel.onmessage = (event: MessageEvent) => {
        if (event.data?.type === "changed") notifyListeners();
      };
    } catch { /* Same-view subscriptions work even when BroadcastChannel is not available. */ }
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size && channel) {
      channel.close();
      channel = null;
    }
  };
}
