import { expect, vi } from "vitest";

// Shared capture for the application-log facade (`@/lib/logging/log`). An instrumentation test
// mocks the facade with `createLogModuleMock()` and reads back the lines the app WROTE (level +
// message), whichever facade entry point (`log.<level>`, `logError`, `writeLog`) wrote them.
//
//   vi.mock("@/lib/logging/log", async () =>
//     (await import("@/test/log-capture")).createLogModuleMock(),
//   );

export type CapturedLevel = "trace" | "debug" | "info" | "warn" | "error";

export type CapturedLine = { level: CapturedLevel; message: string };

// AC-010: the area prefixes every new line starts with.
export const AREA_PREFIXES = [
  "app",
  "workspace",
  "tree",
  "tab",
  "nav",
  "table",
  "sql",
  "script",
  "variables",
  "settings",
  "shortcuts",
  "layout",
  "palette",
  "backup",
  "mock",
  "update",
  "db",
] as const;

const AREA_PREFIX = new RegExp(`^(${AREA_PREFIXES.join("|")}): `);

const captured: CapturedLine[] = [];

function record(level: CapturedLevel, message: unknown) {
  captured.push({ level, message: String(message) });
}

export function createLogModuleMock() {
  const writer = (level: CapturedLevel) =>
    vi.fn((message: string) => record(level, message));
  return {
    writeLog: vi.fn((level: CapturedLevel, message: string) =>
      record(level, message),
    ),
    log: {
      trace: writer("trace"),
      debug: writer("debug"),
      info: writer("info"),
      warn: writer("warn"),
      error: writer("error"),
    },
    logError: vi.fn((message: string, error: unknown) =>
      record("error", `${message}: ${String(error)}`),
    ),
  };
}

export function logLines(): CapturedLine[] {
  return [...captured];
}

export function clearLogLines() {
  captured.length = 0;
}

export function linesMatching(
  pattern: RegExp,
  level?: CapturedLevel,
): CapturedLine[] {
  return captured.filter(
    (line) =>
      pattern.test(line.message) &&
      (level === undefined || line.level === level),
  );
}

// TC-011: every captured line starts with an allowed `<area>: ` prefix.
export function expectAreaPrefixed() {
  for (const line of captured) {
    expect(line.message).toMatch(AREA_PREFIX);
  }
}
