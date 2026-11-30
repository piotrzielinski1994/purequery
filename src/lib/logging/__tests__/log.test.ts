import { invoke } from "@tauri-apps/api/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { log, logError } from "@/lib/logging/log";

// The facade's transport is the native `log_message` command; `invoke` (the native boundary, NOT
// the SUT) is mocked while the facade runs for real. A Tauri host is simulated the way the facade
// detects one: `__TAURI_INTERNALS__` on `window`.
vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

const mockedInvoke = vi.mocked(invoke);

type HostWindow = Window & { __TAURI_INTERNALS__?: unknown };

function simulateTauriHost() {
  (window as HostWindow).__TAURI_INTERNALS__ = {};
}

beforeEach(() => {
  mockedInvoke.mockReset();
  mockedInvoke.mockResolvedValue(undefined);
});

afterEach(() => {
  delete (window as HostWindow).__TAURI_INTERNALS__;
  vi.restoreAllMocks();
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("log facade in a Tauri host", () => {
  // AC-001, TC-001 - side-effect-contract: one info write reaches the transport with the exact message.
  it("should send one info line with the exact message to the transport if log.info is called in a Tauri host", () => {
    simulateTauriHost();

    log.info("tree: rename node_id=n1");

    expect(mockedInvoke).toHaveBeenCalledTimes(1);
    expect(mockedInvoke).toHaveBeenCalledWith("log_message", {
      level: "info",
      message: "tree: rename node_id=n1",
    });
  });

  // AC-002, TC-002 - side-effect-contract: every facade level reaches the transport unchanged.
  it("should send each of the five levels to the transport with the same level if each is called", () => {
    simulateTauriHost();

    log.trace("t");
    log.debug("d");
    log.info("i");
    log.warn("w");
    log.error("e");

    expect(mockedInvoke.mock.calls).toEqual([
      ["log_message", { level: "trace", message: "t" }],
      ["log_message", { level: "debug", message: "d" }],
      ["log_message", { level: "info", message: "i" }],
      ["log_message", { level: "warn", message: "w" }],
      ["log_message", { level: "error", message: "e" }],
    ]);
  });

  // AC-003, TC-003 - behavior: a rejected transport is swallowed (no throw, no unhandled rejection).
  it("should return normally and leave no unhandled rejection if the transport rejects", async () => {
    simulateTauriHost();
    mockedInvoke.mockRejectedValue(new Error("ipc down"));

    expect(() => log.error("x")).not.toThrow();
    await flush();
    expect(mockedInvoke).toHaveBeenCalledWith("log_message", {
      level: "error",
      message: "x",
    });
  });

  // AC-003, TC-004 - behavior: a transport that throws synchronously is swallowed.
  it("should return normally if the transport throws synchronously", () => {
    simulateTauriHost();
    mockedInvoke.mockImplementation(() => {
      throw new Error("command missing");
    });

    expect(() => log.warn("x")).not.toThrow();
    expect(mockedInvoke).toHaveBeenCalledTimes(1);
  });

  // AC-004, TC-005 - behavior: the facade is synchronous for its caller (no promise to await).
  it("should return undefined if log.info is called", () => {
    simulateTauriHost();

    expect(log.info("x")).toBeUndefined();
    expect(mockedInvoke).toHaveBeenCalledTimes(1);
  });

  // AC-006, TC-007 - side-effect-contract: logError writes one error line "<message>: <String(error)>".
  it("should send one error line joining the message and the stringified error if logError is called", () => {
    simulateTauriHost();

    logError("save failed", new Error("disk full"));

    expect(mockedInvoke).toHaveBeenCalledTimes(1);
    expect(mockedInvoke).toHaveBeenCalledWith("log_message", {
      level: "error",
      message: "save failed: Error: disk full",
    });
  });
});

describe("log facade without a Tauri host", () => {
  // AC-005, TC-006 - behavior: no host -> the console method of the same level, transport untouched;
  // trace goes to console.debug.
  it("should write to the console method of the same level and skip the transport if no Tauri host is present", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const debug = vi.spyOn(console, "debug").mockImplementation(() => {});

    log.info("x");
    log.trace("y");

    expect(info).toHaveBeenCalledWith("x");
    expect(debug).toHaveBeenCalledWith("y");
    expect(mockedInvoke).not.toHaveBeenCalled();
  });
});
