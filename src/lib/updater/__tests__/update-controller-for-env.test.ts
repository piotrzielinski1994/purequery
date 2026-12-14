import { beforeEach, describe, expect, it, vi } from "vitest";
import { createUpdateControllerForEnv } from "@/lib/updater/update-controller-for-env";
import {
  clearLogLines,
  expectAreaPrefixed,
  linesMatching,
  logLines,
} from "@/test/log-capture";

const host = vi.hoisted(() => ({ isTauri: false }));
const invoke = vi.hoisted(() => vi.fn());
const listen = vi.hoisted(() => vi.fn());
const relaunch = vi.hoisted(() => vi.fn());

vi.mock("@tauri-apps/api/core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tauri-apps/api/core")>()),
  isTauri: () => host.isTauri,
  invoke,
}));

vi.mock("@tauri-apps/api/event", () => ({ listen }));

vi.mock("@tauri-apps/plugin-process", () => ({ relaunch }));

vi.mock("@/lib/logging/log", async () =>
  (await import("@/test/log-capture")).createLogModuleMock(),
);

beforeEach(() => {
  vi.clearAllMocks();
  clearLogLines();
  host.isTauri = false;
});

describe("update controller outside a Tauri host (AC-012)", () => {
  // TC-017, AC-012 - behavior + side-effect-contract: jsdom has no Tauri host, so the noop controller answers and no update command is invoked.
  it("should use the noop controller and invoke no update command if there is no Tauri host", async () => {
    const controller = createUpdateControllerForEnv();

    const update = await controller.check();

    expect(update).toBeNull();
    const updateCommands = invoke.mock.calls
      .map((call) => String(call[0]))
      .filter((command) => command.includes("update"));
    expect(updateCommands).toEqual([]);
  });
});

describe("update controller in a Tauri host", () => {
  // side-effect-contract: the shared delta controller logs through the app facade with the
  // "update: " area prefix, one line per step, no duplicate from a second logging layer.
  it("should write each update line once with the update: prefix if check, install and relaunch each run once", async () => {
    host.isTauri = true;
    invoke.mockImplementation((command: string) =>
      Promise.resolve(
        command === "update_check" ? { version: "0.1.4" } : undefined,
      ),
    );
    listen.mockResolvedValue(() => {});
    relaunch.mockResolvedValue(undefined);
    const controller = createUpdateControllerForEnv();

    const update = await controller.check();
    await update?.downloadAndInstall(() => {});
    await update?.relaunch();

    expect(invoke.mock.calls.map((call) => call[0])).toEqual([
      "update_check",
      "update_install",
    ]);
    expect(listen).toHaveBeenCalledWith(
      "update-progress",
      expect.any(Function),
    );
    expect(relaunch).toHaveBeenCalledTimes(1);
    expect(logLines().map((line) => line.message)).toEqual([
      "update: check available=true version=0.1.4",
      "update: install start version=0.1.4",
      "update: install done version=0.1.4",
      "update: relaunch version=0.1.4",
    ]);
    expect(linesMatching(/^update: /, "info")).toHaveLength(4);
    expectAreaPrefixed();
  });
});
