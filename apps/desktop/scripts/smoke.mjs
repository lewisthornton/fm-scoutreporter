/**
 * End-to-end smoke test of the built desktop app (release/win-unpacked), without Football Manager:
 * starts the app with a throwaway profile, then drives the page over the Chrome DevTools protocol.
 * Checks the bridge exists, a scan without FM fails cleanly, the sample scan is stored as a SQLite
 * scan database and loads into every screen, Growth compares two scans, and synthetic career
 * restrictions survive a process restart and later explicitly associated scans.
 *
 * With Football Manager running, the scan step scans the real game instead: first with the default
 * setting (FM's search and your club; refused with an explanation when FM has no search result),
 * then the whole save. It checks the scans were read and stored, deletes them, and carries on with
 * the sample scans.
 *
 *   node apps/desktop/scripts/smoke.mjs [path to Scout Reporter Custom.exe]
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const desktopDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const exe = process.argv[2] ?? join(desktopDir, "release", "win-unpacked", "Scout Reporter Custom.exe");
const profile = mkdtempSync(join(tmpdir(), "sr-smoke-"));
const debugPort = 9333;
const sampleFile = join(desktopDir, "..", "..", "packages", "core", "fixtures", "scan-sample.json");
const sample = JSON.parse(readFileSync(sampleFile, "utf8"));
const samplePlayer = sample.players[0];

// Simulate a legacy profile that opted into analytics.
const legacyProfile = join(profile, "Scout Reporter Custom");
mkdirSync(legacyProfile);
writeFileSync(join(legacyProfile, "settings.json"), JSON.stringify({ usageStats: true, language: "en" }));
const launch = () => spawn(exe, [`--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`], { stdio: "ignore" });
let app = launch();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? `: ${detail}` : ""}`);
  if (!ok) failures++;
}

async function pageSocket() {
  for (let i = 0; i < 60; i++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json`)).json();
      const page = targets.find((t) => t.type === "page" && t.url.includes("/desktop"));
      if (page) return page.webSocketDebuggerUrl;
    } catch {
      // not up yet
    }
    await sleep(500);
  }
  throw new Error("The app's window did not open.");
}

function cdp(url) {
  const ws = new WebSocket(url);
  let id = 0;
  const pending = new Map();
  const requests = [];
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.method === "Network.requestWillBeSent") {
      requests.push({ url: msg.params.request.url, type: msg.params.type });
    }
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  };
  const ready = new Promise((r) => (ws.onopen = r));
  async function command(method, params = {}) {
    const n = ++id;
    const res = new Promise((r) => pending.set(n, r));
    ws.send(JSON.stringify({ id: n, method, params }));
    const msg = await res;
    if (msg.error) throw new Error(msg.error.message);
    return msg.result;
  }
  return {
    ready,
    command,
    requests,
    close: () => ws.close(),
    async eval(expression) {
      const result = await command("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (result?.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? "evaluation failed");
      return result?.result?.value;
    },
  };
}

async function waitFor(page, expression, timeoutMs = 20_000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await page.eval(expression).catch(() => false)) return true;
    await sleep(250);
  }
  return false;
}

/** The header and the start of the page, to show what the page looked like when a check failed. */
const pageText = (page) =>
  page
    .eval("`${location.pathname} | header: ${document.querySelector('header')?.innerText ?? ''} | main: ${document.querySelector('main')?.innerText ?? ''}`.replace(/\\s+/g, ' ').slice(0, 600)")
    .catch((e) => `page unreachable (${e.message})`);

/** True when the player list's table has a column headed `name`. */
const listColumn = (name) => `[...document.querySelectorAll("main th")].some((th) => th.innerText.includes(${JSON.stringify(name)}))`;

/** Open a page and wait until it is the one showing: setting location.href only starts the load. */
const navigate = async (page, path) => {
  const url = `new URL(${JSON.stringify(path)}, location.origin).href`;
  await page.eval(`(location.href = ${url}, true)`);
  await waitFor(page, `location.href === ${url} && document.readyState === "complete"`);
};

// Use the actual controls rather than writing the restriction store from the test. English is
// the default disposable profile language, and player identities come only from the sample.
const button = (label) => `[...document.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === ${JSON.stringify(label)} || b.textContent.trim() === ${JSON.stringify(label)})`;
const careerSelect = "document.querySelector('select[aria-label=Career]')";
const careerInput = "document.querySelector('input[aria-label=\"Career name\"]') ?? [...document.querySelectorAll('input')].find(i => [...i.labels ?? []].some(l => l.textContent.trim() === 'Career name'))";
const editor = "[...document.querySelectorAll('fieldset')].find(g => g.querySelector('legend')?.textContent.trim() === 'Excluded positions')";
const exclusion = (slot) => `(${editor}) && [...(${editor}).querySelectorAll('input[type=checkbox]')].find(i => i.getAttribute('aria-label') === ${JSON.stringify(slot)} || [...i.labels ?? []].some(l => l.textContent.trim().split(/\\s+/)[0] === ${JSON.stringify(slot)}))`;
const associated = (name) => `document.body.innerText.replace(/\\s+/g, ' ').includes(${JSON.stringify(`Scan career: ${name}`)})`;
const selected = (name) => `${careerSelect}?.selectedOptions[0]?.textContent.trim() === ${JSON.stringify(name)}`;

async function clickButton(page, label) {
  const control = button(label);
  if (!(await waitFor(page, `!!(${control}) && !(${control}).disabled`))) throw new Error(`Button unavailable: ${label}`);
  await page.eval(`(${control}).click()`);
}

async function createCareer(page, name) {
  if (!(await waitFor(page, `!!(${careerInput})`))) throw new Error("Career name input not available");
  await page.eval(`(() => {
    const input = ${careerInput};
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(name)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await clickButton(page, "Create career");
  const option = `[...(${careerSelect})?.options ?? []].find(o => o.textContent.trim() === ${JSON.stringify(name)})`;
  if (!(await waitFor(page, `!!(${option})`))) throw new Error(`Career was not created: ${name}`);
  await page.eval(`(() => {
    const select = ${careerSelect};
    select.value = (${option}).value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  if (!(await waitFor(page, selected(name)))) throw new Error(`Career was not selected: ${name}`);
}

async function reopenOriginalSample(page) {
  await navigate(page, "/desktop");
  const row = "[...document.querySelectorAll('main li')].find(li => li.innerText.includes('Smoke test scan'))";
  if (await waitFor(page, `(${row})?.innerText.includes('In use')`, 1000)) return;
  const use = `[...(${row})?.querySelectorAll('button') ?? []].find(b => b.textContent.trim() === 'Use' && !b.disabled)`;
  if (!(await waitFor(page, `!!(${use})`))) throw new Error("Original sample scan unavailable");
  await page.eval(`(${use}).click()`);
  if (!(await waitFor(page, `(${row})?.innerText.includes('In use')`))) throw new Error("Original sample never became active");
}

async function expectExclusion(page, slot, checked, enabled) {
  const control = `(${exclusion(slot)})`;
  return waitFor(page, `!!${control} && ${control}.checked === ${checked} && ${control}.disabled === ${!enabled}`);
}

async function editExclusion(page, slot, checked, keyboard = false) {
  if (keyboard) {
    const focused = await page.eval(`(() => { const input = ${exclusion(slot)}; input.focus(); return document.activeElement === input; })()`);
    if (!focused) return false;
    await page.command("Input.dispatchKeyEvent", { type: "keyDown", key: " ", code: "Space", windowsVirtualKeyCode: 32 });
    await page.command("Input.dispatchKeyEvent", { type: "keyUp", key: " ", code: "Space", windowsVirtualKeyCode: 32 });
  } else {
    await page.eval(`(${exclusion(slot)}).click()`);
  }
  return (await expectExclusion(page, slot, checked, true)) &&
    (await waitFor(page, "document.body.innerText.includes('Exclusions saved.')"));
}

// Close the actual Electron window and wait for the parent process to exit, ensuring this is
// more than a renderer reload. This exercises restart against the same disposable data root.
async function exitApp(page) {
  const exited = new Promise(resolve => app.once('exit', resolve));
  await page.eval("(setTimeout(() => window.close(), 100), true)");
  let timeout;
  const timedOut = new Promise(resolve => { timeout = setTimeout(() => resolve(false), 10_000); });
  const done = await Promise.race([exited.then(() => true), timedOut]);
  clearTimeout(timeout);
  return done;
}

const forbiddenRequest = ({ url, type }) => {
  const origin = new URL(url).origin;
  return ["https://stats.sebastianfoder.com", "https://sebastianfoder.com"].includes(origin) ||
    (type === "Script" && /^https?:\/\//.test(url));
};

async function checkNoRemoteScripts(page) {
  const resources = await page.eval(`[
    ...performance.getEntriesByType("resource").map(r => ({ url: r.name, type: r.initiatorType === "script" ? "Script" : r.initiatorType })),
    ...Array.from(document.scripts).filter(s => s.src).map(s => ({ url: s.src, type: "Script" }))
  ]`);
  const forbidden = resources.filter(forbiddenRequest);
  check("no remote executable scripts or upstream telemetry resources in the document", forbidden.length === 0, JSON.stringify(forbidden));
}

try {
  let page = cdp(await pageSocket());
  await page.ready;
  // The window's target can show up while it still holds the first blank page (no preload there),
  // so wait until /desktop itself has loaded before checking anything.
  await waitFor(page, "location.pathname.startsWith('/desktop') && document.readyState === 'complete'");

  check(
    "preload bridge is exposed",
    await waitFor(page, "typeof window.scoutReporterDesktop === 'object'", 10_000),
    await page.eval("location.href").catch(() => "page unreachable"),
  );
  check("Node is not exposed to the page", (await page.eval("typeof require === 'undefined' && typeof process === 'undefined'")) === true);
  check("legacy usage statistics preference loads disabled", (await page.eval("window.scoutReporterDesktop.getSettings()")).usageStats === false);
  await checkNoRemoteScripts(page);
  // Attach the network observer before reloading so early requests and later lazy scripts are covered.
  await page.command("Network.enable");
  const previousDocument = await page.eval("performance.timeOrigin");
  await page.command("Page.reload", { ignoreCache: true });
  check("reload after enabling network observation", await waitFor(page, `performance.timeOrigin !== ${previousDocument} && document.readyState === "complete" && !!window.scoutReporterDesktop`));
  const statsDisabled = await page.eval(`(async () => {
    const api = window.scoutReporterDesktop;
    const written = await api.setSettings({ usageStats: true });
    const read = await api.getSettings();
    return written.usageStats === false && read.usageStats === false;
  })()`);
  check("IPC cannot enable usage statistics", statsDisabled);
  check("persisted usage statistics remain disabled", JSON.parse(readFileSync(join(legacyProfile, "settings.json"), "utf8")).usageStats === false);
  check("footer credits the upstream author locally", await page.eval(
    `!!document.querySelector('footer a[href="https://sebastianfoder.com"]') && !document.querySelector("sf-hub")`,
  ));
  // The bundled fonts come through the scoutreporter:// handler; when they fail, the window quietly
  // falls back to a system font with faked bold.
  const fonts = "[...document.fonts].map((f) => `${f.family} ${f.status}`)";
  const fontsOk = await waitFor(
    page,
    "document.fonts.ready.then(() => [...document.fonts].some((f) => f.family === 'Sofia Sans' && f.status === 'loaded') && ![...document.fonts].some((f) => f.status === 'error'))",
  );
  check("the bundled fonts load", fontsOk, fontsOk ? "" : JSON.stringify(await page.eval(fonts)));

  const disabledUpdate = await page.eval(`(async () => {
    const api = window.scoutReporterDesktop;
    await api.setSettings({ checkUpdates: true });
    const inactive = s => !s.available && !s.latest && !s.checkedAt && !s.install && !s.checking && !s.error;
    return inactive(await api.getUpdateState()) && inactive(await api.checkForUpdate()) && inactive(await api.installUpdate());
  })()`);
  check("manual check and install stay disabled", disabledUpdate);

  // Scan search (also F9) keeps only FM's search and your club.
  const firstScan = await page.eval("window.scoutReporterDesktop.scan('search')");
  const fmRunning = firstScan?.ok === true || firstScan?.code === "no-search";
  if (firstScan?.ok) {
    // FM is running with a search result: the app took that search.
    const live = firstScan.snapshot;
    const found = (live.searchPlayers ?? 0) + (live.searchStaff ?? 0);
    check(
      "FM is running: the scan keeps FM's search and your club",
      live.scope === "search" && found > 0 && live.players + live.staff >= found && existsSync(join(profile, "Scout Reporter Custom", "scans", live.id, "scan.sqlite")),
      `FM search ${live.searchPlayers ?? 0} players and ${live.searchStaff ?? 0} staff; kept ${live.players} players, ${live.staff} staff, ${Math.round((live.bytes ?? 0) / 1e6)} MB`,
    );
    await page.eval(`window.scoutReporterDesktop.deleteSnapshot(${JSON.stringify(live.id)})`);
  } else if (fmRunning) {
    check("FM is running without a search: the scan is refused with an explanation", typeof firstScan.message === "string" && firstScan.message.includes("Player Search"), firstScan.message);
  } else {
    check("scanning without FM fails cleanly", firstScan && firstScan.ok === false && typeof firstScan.message === "string", firstScan?.code);
  }
  if (fmRunning) {
    // Scan save: the whole save.
    const whole = await page.eval("window.scoutReporterDesktop.scan('full')");
    check(
      "FM is running: a whole-save scan is read and stored as a scan database",
      whole?.ok === true && whole.snapshot.scope !== "search" && whole.snapshot.players > 1000 && existsSync(join(profile, "Scout Reporter Custom", "scans", whole.snapshot.id, "scan.sqlite")),
      whole?.ok ? `${whole.snapshot.players} players, ${whole.snapshot.staff} staff, ${Math.round((whole.snapshot.bytes ?? 0) / 1e6)} MB` : whole?.message,
    );
    if (whole?.ok) await page.eval(`window.scoutReporterDesktop.deleteSnapshot(${JSON.stringify(whole.snapshot.id)})`);
  }

  const stored = await page.eval("window.scoutReporterDesktop.loadSampleScan()");
  check(
    "sample scan is stored as a scan database",
    stored?.ok === true && existsSync(join(profile, "Scout Reporter Custom", "scans", stored.snapshot.id, "scan.sqlite")) && stored.snapshot.bytes > 0,
    stored?.snapshot?.id ?? stored?.message,
  );
  check(
    "sample scan loads into the app",
    await waitFor(page, "document.body.innerText.includes('66 players scanned')"),
  );

  // Rename and star a scan: stored in the index, and shown on the Scans page.
  const renamed = await page.eval(
    `window.scoutReporterDesktop.updateSnapshot(${JSON.stringify(stored?.snapshot?.id)}, { name: "Smoke test scan", favorite: true })`,
  );
  await navigate(page, "/desktop");
  const shown = await waitFor(
    page,
    "[...document.querySelectorAll('main li')].some((li) => li.innerText.includes('Smoke test scan') && li.querySelector('button[aria-pressed=true]'))",
  );
  check("a stored scan can be renamed and starred", renamed?.name === "Smoke test scan" && renamed?.favorite === true && shown, JSON.stringify(renamed));

  await navigate(page, "/players");
  // The Potential column only appears when the import has CA and PA.
  check("player list scores scanned players, with CA/PA", await waitFor(page, `${listColumn("vs Age")} && ${listColumn("Potential")}`));

  // "Show my players": your club's players (the squad from the scan) can be hidden from the list.
  const clubPlayers = sample.players.filter((p) => p.club === sample.meta.myClub).length;
  const toggle = `[...document.querySelectorAll("main label")].find((l) => l.innerText.includes("Show my players (${clubPlayers})"))?.querySelector("input")`;
  const toggleShown = await waitFor(page, `!!${toggle}`);
  if (toggleShown) await page.eval(`(${toggle}.click(), true)`);
  const hidesMine = toggleShown && (await waitFor(page, `document.querySelector("main").innerText.includes("of ${sample.players.length - clubPlayers}")`));
  if (toggleShown) await page.eval(`(${toggle}.click(), true)`);
  const showsAgain = hidesMine && (await waitFor(page, `document.querySelector("main").innerText.includes("of ${sample.players.length}")`));
  check("the player list can hide your own players", showsAgain, toggleShown ? "" : await pageText(page));

  await navigate(page, `/players/${samplePlayer.uid}?source=scouting`);
  check(
    "player profile opens from the scan",
    await waitFor(page, `document.querySelector('main').innerText.includes(${JSON.stringify(samplePlayer.name)}) && document.querySelector('main').innerText.includes("Current ability")`),
  );

  await navigate(page, "/staff");
  check("staff screen shows scanned staff", await waitFor(page, "document.body.innerText.includes('120 staff')"));

  await page.eval("window.scoutReporterDesktop.loadSampleScan()");
  await navigate(page, "/growth");
  check("Growth compares two scans", await waitFor(page, "document.body.innerText.includes('66 players') && document.querySelectorAll('tbody tr').length > 0"));

  const list = await page.eval("window.scoutReporterDesktop.listSnapshots()");
  check("two snapshots stored", Array.isArray(list) && list.length === 2);

  await navigate(page, "/squad");
  const clubSize = sample.players.filter((p) => p.club === sample.meta.myClub).length;
  check("Squad uses the scanned club's players", await waitFor(page, `document.querySelector('main').innerText.includes(${JSON.stringify(sample.players.find((p) => p.club === sample.meta.myClub).name)})`), `${clubSize} players`);

  // Hide hidden attributes: reload the scan, then the player list has no Potential column.
  await page.eval("window.scoutReporterDesktop.setSettings({ hideHidden: true })");
  await navigate(page, "/desktop");
  const useButton = "[...document.querySelectorAll('li')].filter((li) => li.innerText.includes('Sample scan')).flatMap((li) => [...li.querySelectorAll('button')]).find((b) => b.textContent.trim() === 'Use' && !b.disabled)";
  await waitFor(page, `!!${useButton}`);
  // Mark the scan's row, press Use, and wait until the row says "In use" (set once loading is done).
  await page.eval(`(() => { const b = ${useButton}; b.closest('li').dataset.smoke = 'use'; b.click(); return true; })()`);
  const inUse = await waitFor(page, "document.querySelector('[data-smoke=use]')?.innerText.includes('In use')");
  await navigate(page, "/players");
  const hidden = inUse && (await waitFor(page, `${listColumn("vs Age")} && !${listColumn("Potential")}`));
  check("hiding hidden attributes removes CA/PA", hidden, hidden ? "" : inUse ? await pageText(page) : "the scan never showed as in use");

  // The app has no CSV import panel: its data comes from scanning FM.
  const withImport = [];
  for (const path of ["/players", "/players/best-xi", "/squad", "/staff", "/staff/backroom"]) {
    await navigate(page, path);
    await waitFor(page, "!!document.querySelector('main h1')");
    const shown = await page.eval(
      "!!document.querySelector('section[aria-label=Import]') || [...document.querySelectorAll('button')].some((b) => b.textContent.includes('Load test data'))",
    );
    if (shown) withImport.push(path);
  }
  check("no CSV import panel in the app", withImport.length === 0, withImport.join(", "));
  await checkNoRemoteScripts(page);
  const forbidden = page.requests.filter(forbiddenRequest);
  check("network observer captured requests after reload and navigation", page.requests.length > 0);
  check("no upstream telemetry or external script requests during smoke", forbidden.length === 0, JSON.stringify(forbidden));

  // SR1: Richard Airey in the synthetic scan is naturally capable at DL and DR. Never use
  // the live game result for career/restriction persistence checks, even if FM was running.
  const twoSided = sample.players.find(p => p.club === sample.meta.myClub && p.positions.DL === 20 && p.positions.DR === 20 && Object.keys(p.positions).length === 2);
  if (!twoSided) throw new Error("The synthetic scan must contain a D (RL) player");
  const playerPath = `/players/${twoSided.uid}?source=squad`;
  const careerA = "Synthetic smoke career A";
  const careerB = "Synthetic smoke career B";
  await reopenOriginalSample(page);
  await createCareer(page, careerA);
  check("SR1 new career does not automatically associate the scan", await waitFor(page, associated("Unassociated")));
  await clickButton(page, "Associate scan");
  check("SR1 explicit scan association is displayed", await waitFor(page, associated(careerA)));
  const depthRow = (slot) => `[...document.querySelectorAll('section[aria-labelledby="squad-depth"] tbody tr')].find(row => row.cells[0]?.querySelector('span')?.textContent.trim() === ${JSON.stringify(slot)})`;
  const depthHas = (slot) => `!!(${depthRow(slot)})?.querySelector('a[href*="/${twoSided.uid}?source=squad"]')`;
  await navigate(page, "/squad");
  check("SR1 baseline squad depth shows the synthetic player at DL and DR", await waitFor(page, `${depthHas("DL")} && ${depthHas("DR")}`));
  await navigate(page, playerPath);
  check("SR1 associated D (RL) has editable DL and DR", (await expectExclusion(page, "DL", false, true)) && (await expectExclusion(page, "DR", false, true)));
  check("SR1 keyboard editing excludes DR only and acknowledges persistence", (await editExclusion(page, "DR", true, true)) && (await expectExclusion(page, "DL", false, true)));

  // Both recommendation views expose the active rule and a source-specific route back to editing.
  await navigate(page, "/squad");
  const restrictedLink = (cohort) => `[...document.querySelectorAll('section[aria-label="Excluded positions"] a')].find(a => a.getAttribute('href')?.includes(${JSON.stringify(`/${twoSided.uid}?source=${cohort}`)}))`;
  check("SR1 squad refresh shows active DR restriction", await waitFor(page, `!!(${restrictedLink("squad")}) && (${restrictedLink("squad")}).parentElement.innerText.includes('DR')`));
  check("SR1 actual squad depth removes DR but retains DL", await waitFor(page, `!!(${depthRow("DR")}) && !(${depthHas("DR")}) && ${depthHas("DL")}`));
  await page.eval(`(${restrictedLink("squad")}).click()`);
  check("SR1 squad side panel displays saved restriction", await expectExclusion(page, "DR", true, true));
  await page.command("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await page.command("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  check("SR1 closing side panel restores focus to player link", await waitFor(page, `document.activeElement === (${restrictedLink("squad")})`));
  await navigate(page, "/players/best-xi");
  check("SR1 Best XI refresh shows the same career rule", await waitFor(page, `!!(${restrictedLink("scouting")}) && (${restrictedLink("scouting")}).parentElement.innerText.includes('DR')`));
  check("SR1 Best XI does not select the excluded player at DR", await waitFor(page, `(() => { const row = [...document.querySelectorAll('main table tbody tr')].find(r => r.cells[0]?.textContent.trim() === 'DR'); return !!row && !row.querySelector('a[href*="/${twoSided.uid}?source=scouting"]'); })()`));

  // Verify the added workflow also obeyed SR0's network prohibitions before closing.
  const beforeRestartForbidden = page.requests.filter(forbiddenRequest);
  check("SR1 career editing makes no upstream telemetry or remote script requests", beforeRestartForbidden.length === 0, JSON.stringify(beforeRestartForbidden));
  const exited = await exitApp(page);
  check("SR1 app exits before restart", exited);
  if (!exited) throw new Error("App did not exit after closing its window");
  page.close();
  app = launch();
  page = cdp(await pageSocket());
  await page.ready;
  await page.command("Network.enable");
  await waitFor(page, "location.pathname.startsWith('/desktop') && document.readyState === 'complete'");
  check("SR1 selected career and scan association restore on process restart", await waitFor(page, `${associated(careerA)} && ${selected(careerA)}`));
  await navigate(page, playerPath);
  check("SR1 DR restriction restores on process restart", (await expectExclusion(page, "DR", true, true)) && (await expectExclusion(page, "DL", false, true)));

  // A fresh capture has a different snapshot id despite carrying the same synthetic UID.
  const recentA = await page.eval("window.scoutReporterDesktop.loadSampleScan()");
  check("SR1 later sample stored under a new snapshot ID", recentA?.ok === true && recentA.snapshot.id !== stored?.snapshot?.id);
  check("SR1 later scan initially has no career", await waitFor(page, associated("Unassociated")));
  await clickButton(page, "Continue without career");
  await navigate(page, playerPath);
  check("SR1 continuing without association does not inherit restrictions", (await expectExclusion(page, "DR", false, false)) && (await expectExclusion(page, "DL", false, false)));
  await clickButton(page, "Associate scan");
  check("SR1 later explicitly associated scan restores DR exclusion", (await waitFor(page, associated(careerA))) && (await expectExclusion(page, "DR", true, true)));

  await createCareer(page, careerB);
  check("SR1 selecting a different career does not relabel existing data", (await waitFor(page, associated(careerA))) && (await expectExclusion(page, "DR", true, true)));
  const recentB = await page.eval("window.scoutReporterDesktop.loadSampleScan()");
  check("SR1 second career uses another stored scan", recentB?.ok === true && recentB.snapshot.id !== recentA?.snapshot?.id);
  await waitFor(page, associated("Unassociated"));
  await clickButton(page, "Associate scan");
  check("SR1 same UID in career B does not inherit A's restriction", (await waitFor(page, associated(careerB))) && (await expectExclusion(page, "DR", false, true)));

  await reopenOriginalSample(page);
  check("SR1 reopening an older scan restores its original career", await waitFor(page, associated(careerA)));
  await navigate(page, playerPath);
  check("SR1 original restriction still present in career A", await expectExclusion(page, "DR", true, true));
  check("SR1 removing DR saves the reversal", (await editExclusion(page, "DR", false)) && (await expectExclusion(page, "DL", false, true)));
  await navigate(page, "/desktop");
  await navigate(page, playerPath);
  check("SR1 reversed restriction remains removed after navigation", (await expectExclusion(page, "DR", false, true)) && (await expectExclusion(page, "DL", false, true)));

  // Audit closeout: deliberately invalidate one saved rule ONLY in this script's disposable
  // profile, after all normal workflow checks. Never rewrite or repair the fixture afterwards.
  check("SR1 audit fixture saves DR before integrity failure", await editExclusion(page, "DR", true));
  const invalidated = await page.eval(`new Promise((resolve, reject) => {
    const req = indexedDB.open('scoutreporter-careers', 1);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('records', 'readwrite');
      let changed = false;
      const cursor = tx.objectStore('records').openCursor();
      cursor.onsuccess = () => {
        const row = cursor.result;
        if (!row) return;
        if (row.key[0] === 'restriction' && row.key[2] === ${JSON.stringify(String(twoSided.uid))} && row.key[3] === 'DR') {
          row.update({ ...row.value, version: 99 });
          changed = true;
        } else row.continue();
      };
      tx.oncomplete = () => { db.close(); resolve(changed); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  })`);
  check("SR1 audit synthetic malformed record injected", invalidated === true);
  await navigate(page, "/squad");
  check("SR1 audit invalid restriction pauses Squad but keeps the observed roster", await waitFor(page, `document.body.innerText.includes('Automatic recommendations are paused') && !document.querySelector('#squad-setup') && document.querySelector('section[aria-labelledby="squad-observed"]')?.innerText.includes(${JSON.stringify(twoSided.name)})`));
  await navigate(page, "/players/best-xi");
  check("SR1 audit invalid restriction pauses Best XI rather than reporting infeasibility", await waitFor(page, "document.body.innerText.includes('Automatic recommendations are paused') && !document.querySelector('#xi-setup') && !document.body.innerText.includes('Not enough players to fill this formation.')"));
  await navigate(page, playerPath);
  check("SR1 audit profile remains readable but editing and eligibility claims are disabled", await waitFor(page, `document.querySelector('main')?.innerText.includes(${JSON.stringify(twoSided.name)}) && document.body.innerText.includes('Position eligibility cannot be established.') && (${exclusion("DR")})?.disabled === true`));
  await checkNoRemoteScripts(page);
  const afterRestartForbidden = page.requests.filter(forbiddenRequest);
  check("SR1 after restart makes no upstream telemetry or remote script requests", afterRestartForbidden.length === 0, JSON.stringify(afterRestartForbidden));
  page.close();
} catch (e) {
  check("smoke test ran", false, e.message);
} finally {
  app.kill();
  await sleep(1000);
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {
    // files still locked; the OS cleans the temp folder
  }
}

console.log(failures === 0 ? "\nAll checks passed." : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
