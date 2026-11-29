/**
 * Scout Reporter desktop: the website's screens in a window, plus scanning Football Manager's
 * database with the reader (reader/, ScoutReporter.Reader.exe). Windows only for now.
 *
 * Layout of the installed app's resources folder:
 *   web/        Next.js standalone server (apps/web built with SCOUTREPORTER_TARGET=desktop)
 *   reader/     ScoutReporter.Reader.exe
 *   sample/     scan-sample.json (the "Load sample scan" button)
 * User data (%APPDATA%/Scout Reporter Custom): settings.json, scans/<id>/scan.sqlite, scans/latest (work dir).
 *
 * A scan: the reader writes scans/latest/scan.ndjson (one JSON object per line), the database process
 * (db-process.ts) imports it into a new scan.sqlite, and the store keeps it. Scan search (and F9)
 * keeps only FM's search result and your club, which the screens load whole; Scan save keeps the
 * whole save, of which the screens load the part in DEFAULT_LOAD_SCOPE. Growth compares two scans in SQL.
 */
import { app, BrowserWindow, globalShortcut, ipcMain, session, shell, Menu, type IpcMainInvokeEvent } from "electron";
import { existsSync } from "node:fs";
import { appendFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  IPC,
  DEFAULT_LOAD_SCOPE,
  normaliseSettings,
  normaliseSnapshotPatch,
  type DesktopSettings,
  type GrowthPage,
  type GrowthQuery,
  type LoadedScan,
  type ScanOutcome,
  type ScanProgress,
  type ScanScope,
  type UpdateState,
} from "@scoutreporter/core/desktop/bridge";
import type { GrowthSort } from "@scoutreporter/core/scan/growth";
import { DbClient } from "./db-client";
import type { ImportResult } from "./db-ops";
import { runReader } from "./reader";
import { SnapshotStore } from "./snapshots";
import { startWebServer, type WebServer } from "./server";
import { APP_ORIGIN, registerAppScheme, serveAppScheme } from "./app-origin";
import { APP_ID, PRODUCT_NAME, profileDirectory } from "./identity";

const isDev = !app.isPackaged;
// The app folder (apps/desktop in development, resources/app.asar when installed). Not __dirname:
// the bundler bakes that in at build time.
const appRoot = app.getAppPath();
const repoRoot = join(appRoot, "..", "..");
const resources = isDev ? null : process.resourcesPath;

const paths = {
  web: resources ? join(resources, "web") : join(repoRoot, "apps", "web", ".next-desktop", "standalone"),
  reader: resources
    ? join(resources, "reader", "ScoutReporter.Reader.exe")
    : join(repoRoot, "reader", "dist", "ScoutReporter.Reader.exe"),
  sample: resources
    ? join(resources, "sample", "scan-sample.json")
    : join(repoRoot, "packages", "core", "fixtures", "scan-sample.json"),
  preload: join(appRoot, "dist", "preload.js"),
  dbProcess: join(appRoot, "dist", "db-process.js"),
};

// Set both roots before Chromium creates a session or Electron takes the instance lock.
app.setName(PRODUCT_NAME);
const profile = profileDirectory(app.commandLine.getSwitchValue("user-data-dir") || app.getPath("appData"));
app.setPath("userData", profile);
app.setPath("sessionData", profile);

const userData = () => app.getPath("userData");
const store = () => new SnapshotStore(join(userData(), "scans"));
const settingsFile = () => join(userData(), "settings.json");

let settings: DesktopSettings = normaliseSettings({});
let server: WebServer | null = null;
/**
 * Where the window shows the pages: scoutreporter://app (app-origin.ts), the same on every start so
 * what the pages store survives restarts and updates. In development, next dev's own fixed address.
 */
let pageOrigin = "";
let win: BrowserWindow | null = null;

// Has to happen before the app is ready.
registerAppScheme();
let scanning: Promise<ScanOutcome> | null = null;
const db = new DbClient(paths.dbProcess);

/** Share of the progress bar for reading FM; importing into the database takes the rest. */
const READ_SHARE = 0.7;

async function loadSettings() {
  try {
    settings = normaliseSettings(JSON.parse(await readFile(settingsFile(), "utf8")));
  } catch {
    settings = normaliseSettings({});
  }
}

async function saveSettings(patch: unknown) {
  const p = (patch && typeof patch === "object" ? patch : {}) as Partial<DesktopSettings>;
  settings = normaliseSettings({ ...settings, ...p });
  await mkdir(userData(), { recursive: true });
  await writeFile(settingsFile(), JSON.stringify(settings, null, 2));
  applyHotkey();
  return settings;
}

// ---------- updates ----------

// Keep the bridge compatible. All update requests return the same disabled state.
const update: UpdateState = {
  current: app.getVersion(),
  latest: null,
  available: false,
  checkedAt: null,
  checking: false,
  error: null,
  install: null,
};

/** F9 scans FM's search from anywhere while the app runs (a global shortcut: other apps lose F9 meanwhile). */
function applyHotkey() {
  globalShortcut.unregister("F9");
  if (settings.hotkey) globalShortcut.register("F9", () => void scan("search"));
}

function send(channel: string, value: unknown) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, value);
}

/** One scan at a time; a second request (button and F9 together) joins the running one. */
function scan(scope: ScanScope): Promise<ScanOutcome> {
  scanning ??= doScan(scope).finally(() => {
    scanning = null;
  });
  return scanning;
}

async function doScan(scope: ScanScope): Promise<ScanOutcome> {
  let outcome: ScanOutcome;
  if (!existsSync(paths.reader)) {
    outcome = {
      ok: false,
      code: "missing-reader",
      message: isDev ? "The reader is not built yet: run bun run reader:build." : "The reader is missing. Reinstall Scout Reporter.",
      log: [],
    };
  } else {
    const workDir = join(userData(), "scans", "latest");
    await mkdir(workDir, { recursive: true });
    // With a real scan stored already, a thinned-out scan is refused rather than stored.
    const previousExists = (await store().list()).some((s) => !s.sample);
    const started = performance.now();
    const run = await runReader(
      paths.reader,
      workDir,
      settings.database,
      (p: ScanProgress) => send(IPC.scanProgress, { phase: p.phase, progress: p.progress * READ_SHARE }),
      [...(scope === "search" ? ["--only-search"] : []), ...(previousExists ? ["--previous-exists"] : [])],
    );
    const readerMs = performance.now() - started;
    if (run.done) {
      const target = join(workDir, "scan.sqlite");
      try {
        send(IPC.scanProgress, { phase: "importing", progress: READ_SHARE });
        const importStarted = performance.now();
        const imported = await db.request<ImportResult>({ op: "import-lines", source: run.done.file, target }, (share) =>
          send(IPC.scanProgress, { phase: "importing", progress: READ_SHARE + share * (1 - READ_SHARE) }),
        );
        // How long the app's part took, next to the reader's own steps in diagnostics.txt.
        const timing = `App: reader ${ms(readerMs)} (start to finish), import ${ms(performance.now() - importStarted)}`;
        const diagnostics = join(workDir, "diagnostics.txt");
        await appendFile(diagnostics, `
${timing}
`).catch(() => {});
        const { snapshot } = await store().add(target, imported, settings.retention, { diagnostics });
        // The lines file is several times bigger than the database: drop it once imported.
        await rm(run.done.file, { force: true });
        outcome = { ok: true, snapshot, log: [...run.log, `${timing}, total ${ms(performance.now() - started)}`] };
      } catch (e) {
        outcome = { ok: false, code: "failed", message: `The scan could not be stored: ${(e as Error).message}`, log: run.log };
      }
    } else {
      const error = run.error ?? { code: "failed", message: "The scan failed." };
      outcome = { ok: false, code: error.code, message: error.message, log: run.log };
    }
  }
  send(IPC.scanFinished, outcome);
  return outcome;
}

async function loadSample(): Promise<ScanOutcome> {
  let outcome: ScanOutcome;
  try {
    const workDir = join(userData(), "scans", "latest");
    await mkdir(workDir, { recursive: true });
    const target = join(workDir, "sample.sqlite");
    const imported = await db.request<ImportResult>({ op: "import-json", source: paths.sample, target });
    const { snapshot } = await store().add(target, imported, settings.retention, { sample: true });
    outcome = { ok: true, snapshot, log: ["Loaded the sample scan."] };
  } catch (e) {
    outcome = { ok: false, code: "failed", message: `The sample scan could not be loaded: ${(e as Error).message}`, log: [] };
  }
  send(IPC.scanFinished, outcome);
  return outcome;
}

/** "1.23 s" or "456 ms". */
function ms(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(2)} s` : `${Math.round(n)} ms`;
}

const GROWTH_SORTS: GrowthSort[] = ["caChange", "attributeChange", "paChange", "ca", "age", "name"];

/** A Growth query from the page, with only known fields and sane numbers. */
function growthQuery(value: unknown): GrowthQuery {
  const v = (value && typeof value === "object" ? value : {}) as Partial<GrowthQuery>;
  const int = (n: unknown, min: number, max: number) => {
    const x = Number(n);
    return n === undefined || n === null || n === "" || !Number.isFinite(x) ? undefined : Math.min(max, Math.max(min, Math.round(x)));
  };
  return {
    minCaGain: int(v.minCaGain, -200, 200),
    maxAge: int(v.maxAge, 0, 100),
    query: typeof v.query === "string" ? v.query.slice(0, 100) : undefined,
    sort: GROWTH_SORTS.includes(v.sort as GrowthSort) ? (v.sort as GrowthSort) : "caChange",
    dir: v.dir === "asc" ? "asc" : "desc",
    offset: int(v.offset, 0, 1_000_000) ?? 0,
    limit: int(v.limit, 1, 1000) ?? 100,
  };
}

/** Only our own pages may use the bridge. */
function fromApp(event: IpcMainInvokeEvent): boolean {
  const url = event.senderFrame?.url ?? "";
  return !!pageOrigin && url.startsWith(`${pageOrigin}/`);
}

function handle(channel: string, fn: (...args: unknown[]) => unknown) {
  ipcMain.handle(channel, (event, ...args) => {
    if (!fromApp(event)) throw new Error("Not allowed.");
    return fn(...args);
  });
}

function registerIpc() {
  handle(IPC.scan, (scope) => scan(scope === "full" ? "full" : "search"));
  handle(IPC.listSnapshots, () => store().list());
  handle(IPC.loadSnapshot, async (id) => {
    const started = performance.now();
    const loaded = await db.request<LoadedScan>({ op: "load", file: store().scanFile(String(id)), scope: DEFAULT_LOAD_SCOPE });
    console.info(`Loaded scan ${String(id)} in ${ms(performance.now() - started)}`);
    return loaded;
  });
  handle(IPC.compareSnapshots, (fromId, toId, query) =>
    db.request<GrowthPage>({
      op: "compare",
      file: store().scanFile(String(toId)),
      otherFile: store().scanFile(String(fromId)),
      query: growthQuery(query),
    }),
  );
  handle(IPC.deleteSnapshot, (id) => store().delete(String(id)));
  handle(IPC.updateSnapshot, (id, patch) => store().update(String(id), normaliseSnapshotPatch(patch)));
  handle(IPC.loadSample, () => loadSample());
  handle(IPC.getSettings, () => settings);
  handle(IPC.setSettings, (patch) => saveSettings(patch));
  handle(IPC.getUpdateState, () => update);
  handle(IPC.checkForUpdate, () => update);
  handle(IPC.installUpdate, () => update);
  handle(IPC.openDataFolder, async () => {
    const dir = join(userData(), "scans");
    await mkdir(dir, { recursive: true });
    await shell.openPath(dir);
  });
}

/** The self-hosted Umami server: its tracker script, and where it sends page views (Settings, App, Usage stats). */
const STATS_ORIGIN = "https://stats.sebastianfoder.com";
/** The project hub: the footer breadcrumb's script (/badge.js) and the live status it fetches (/api/status.json). */
const PROJECT_HUB_ORIGIN = "https://sebastianfoder.com";

/** Content Security Policy for our pages. Next's inline bootstrap scripts need 'unsafe-inline'; dev also needs eval. */
function contentSecurityPolicy(): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' ${STATS_ORIGIN} ${PROJECT_HUB_ORIGIN}${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' ${STATS_ORIGIN} ${PROJECT_HUB_ORIGIN}${isDev ? " ws:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

/** Development: the policy on next dev's responses (the installed app sets it in serveAppScheme). */
function applyCsp(origin: string) {
  const csp = contentSecurityPolicy();
  session.defaultSession.webRequest.onHeadersReceived({ urls: [`${origin}/*`] }, (details, callback) => {
    callback({ responseHeaders: { ...details.responseHeaders, "Content-Security-Policy": [csp] } });
  });
}

async function createWindow() {
  if (!pageOrigin) return;
  const origin = pageOrigin;
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    title: PRODUCT_NAME,
    backgroundColor: "#162232",
    autoHideMenuBar: true,
    // Installed, the window takes the exe's icon (build/icon.ico); in development the exe is
    // Electron's own, so set ours.
    ...(isDev && { icon: join(appRoot, "build", "icon.png") }),
    webPreferences: {
      preload: paths.preload,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      additionalArguments: [`--sr-version=${app.getVersion()}`],
    },
  });
  // Stay on our pages; everything else (FAQ links, GitHub) opens in the browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith(`${origin}/`) && url !== origin) {
      event.preventDefault();
      if (/^https?:\/\//.test(url)) void shell.openExternal(url);
    }
  });
  win.on("closed", () => {
    win = null;
  });
  win.on("page-title-updated", (event) => event.preventDefault());
  await win.loadURL(`${origin}/desktop`);
}

async function main() {
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }
  app.on("second-instance", () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.on("window-all-closed", () => app.quit());
  app.on("will-quit", () => {
    globalShortcut.unregisterAll();
    server?.stop();
    db.stop();
  });

  // The same id as the installer's shortcuts (electron-builder.yml appId), so Windows groups the
  // window under the Scout Reporter shortcut and its icon on the taskbar.
  app.setAppUserModelId(APP_ID);
  await app.whenReady();
  if (!isDev) Menu.setApplicationMenu(null);
  await loadSettings();
  registerIpc();
  try {
    server = await startWebServer(paths.web);
  } catch (e) {
    const { dialog } = await import("electron");
    dialog.showErrorBox(PRODUCT_NAME, (e as Error).message);
    app.quit();
    return;
  }
  if (process.env.SR_DEV_URL) {
    // next dev runs on a fixed port, and its hot reload needs a websocket to it: load it directly.
    pageOrigin = server.origin;
    applyCsp(server.origin);
  } else {
    pageOrigin = APP_ORIGIN;
    serveAppScheme(server.origin, contentSecurityPolicy(), {
      language: () => settings.language,
      systemLanguages: () => app.getPreferredSystemLanguages(),
    });
  }
  applyHotkey();
  await createWindow();
}

void main();
