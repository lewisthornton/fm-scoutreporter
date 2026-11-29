import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { APP_ID, PRODUCT_NAME, profileDirectory } from "./identity";

const desktop = join(import.meta.dirname, "..");
const config = readFileSync(join(desktop, "electron-builder.yml"), "utf8");

test("installer, executable, shortcut and runtime share the fork identity", () => {
  const pkg = JSON.parse(readFileSync(join(desktop, "package.json"), "utf8"));
  assert.equal(pkg.name, "@scoutreporter/desktop-custom");
  assert.equal(pkg.productName, PRODUCT_NAME);
  assert.equal(APP_ID, "com.lewisthornton.scoutreporter.custom");
  const lines = config.split("\n").map(line => line.trim());
  for (const line of [
    `appId: ${APP_ID}`, `productName: ${PRODUCT_NAME}`, `shortcutName: ${PRODUCT_NAME}`,
    "artifactName: Scout-Reporter-Custom-Setup-${version}.${ext}", "publish: null",
  ]) assert.ok(lines.includes(line), line);
});

test("profile roots keep Chromium, scan and settings data under the custom product", () => {
  assert.equal(profileDirectory("disposable"), join("disposable", "Scout Reporter Custom"));
});

test("desktop review workflow has read access and packages without publishing", () => {
  const workflows = join(desktop, "../..", ".github/workflows");
  for (const file of readdirSync(workflows).filter(name => /\.ya?ml$/.test(name))) {
    const workflow = readFileSync(join(workflows, file), "utf8");
    assert.doesNotMatch(workflow, /contents:\s*write|gh release |bun run release\b/);
  }
  const review = readFileSync(join(workflows, "desktop.yml"), "utf8");
  assert.match(review, /contents: read/);
  assert.match(review, /electron-builder --win nsis --x64 --publish never/);
});
