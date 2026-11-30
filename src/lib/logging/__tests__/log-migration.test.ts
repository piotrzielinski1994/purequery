import { readdirSync, readFileSync } from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// TC-008 (AC-007): a STATIC guard over the source tree (like consume-pureui-engine.test.ts). After the
// migration, no frontend module outside src/lib/logging/ writes to the file log through the old
// `logMessage` bridge or a raw `invoke("log_message")` - the facade is the one write path.

const testDir = dirname(fileURLToPath(import.meta.url));
const srcDir = resolve(testDir, "../../.."); // .../purequery/src
const loggingDir = resolve(srcDir, "lib/logging");

const FORBIDDEN = /logMessage|invoke\(\s*["']log_message["']/;

function collectModules(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "__tests__") {
        collectModules(full, acc);
      }
      continue;
    }
    if (
      /\.(ts|tsx)$/.test(entry.name) &&
      !/\.test\.(ts|tsx)$/.test(entry.name)
    ) {
      acc.push(full);
    }
  }
  return acc;
}

describe("log facade migration", () => {
  // AC-007, TC-008 - behavior: zero direct bridge writes outside src/lib/logging/.
  it("should leave no logMessage or invoke(log_message) call outside src/lib/logging if the migration is done", () => {
    const offenders = collectModules(srcDir)
      .filter((file) => !file.startsWith(loggingDir + sep))
      .filter((file) => FORBIDDEN.test(readFileSync(file, "utf8")))
      .map((file) => relative(srcDir, file));

    expect(offenders).toEqual([]);
  });
});
