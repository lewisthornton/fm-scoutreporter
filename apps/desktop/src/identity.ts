import { join } from "node:path";

export const APP_ID = "com.lewisthornton.scoutreporter.custom";
export const PRODUCT_NAME = "Scout Reporter Custom";

/** A disposable profile root can be supplied by the packaged smoke test. */
export function profileDirectory(root: string): string {
  return join(root, PRODUCT_NAME);
}
