import { existsSync, readdirSync, readFileSync } from "node:fs";

const SKIPPED_DIRS = new Set([
  "node_modules",
  "structure",
  "target",
  "e2e-results",
]);
const SOURCE_FILE = /\.(ts|tsx|js|mjs|css)$/;

function walk(dir: string): string[] {
  if (!existsSync(dir)) {
    return [];
  }
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      return SKIPPED_DIRS.has(entry.name) ? [] : walk(path);
    }
    return SOURCE_FILE.test(entry.name) ? [path] : [];
  });
}

// Every app source/test/storybook file whose text matches `pattern` (this structure folder excluded,
// so the patterns below never match themselves).
export function filesMatching(
  pattern: RegExp,
  dirs: readonly string[] = ["src", "tests", ".storybook"],
): string[] {
  return dirs
    .flatMap((dir) => walk(dir))
    .filter((path) => pattern.test(readFileSync(path, "utf8")));
}

export function existing(paths: readonly string[]): string[] {
  return paths.filter((path) => existsSync(path));
}

export function readText(path: string): string {
  return readFileSync(path, "utf8");
}
