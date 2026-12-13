import { invoke } from "@tauri-apps/api/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { log, logError } from "@/lib/logging/log";
import { setLogRedactions } from "@/lib/logging/redact";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

const mockedInvoke = vi.mocked(invoke);

type HostWindow = Window & { __TAURI_INTERNALS__?: unknown };

beforeEach(() => {
  mockedInvoke.mockReset();
  mockedInvoke.mockResolvedValue(undefined);
});

afterEach(() => {
  setLogRedactions([]);
  delete (window as HostWindow).__TAURI_INTERNALS__;
  vi.restoreAllMocks();
});

describe("log redactions (AC-014)", () => {
  // AC-014, TC-028 (negative) - behavior
  it("should mask every registered value of 4+ characters as *** in a logError tail and keep shorter values if values are registered", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    setLogRedactions(["s3cr", "s3cr3t-long", "abc"]);

    logError(
      "sql: run failed",
      new Error('column "s3cr3t-long" does not exist near s3cr and abc'),
    );

    expect(error).toHaveBeenCalledWith(
      'sql: run failed: Error: column "***" does not exist near *** and abc',
    );
  });

  // AC-014, TC-028 (negative) - side-effect-contract
  it("should send the distinct 4+ character values to set_log_redactions and mask the facade line if a Tauri host is present", () => {
    (window as HostWindow).__TAURI_INTERNALS__ = {};

    setLogRedactions(["pa55word", "ab", "pa55word"]);
    log.warn("tree: connect failed error=pa55word rejected");

    expect(mockedInvoke.mock.calls).toEqual([
      ["set_log_redactions", { values: ["pa55word"] }],
      [
        "log_message",
        { level: "warn", message: "tree: connect failed error=*** rejected" },
      ],
    ]);
  });
});
