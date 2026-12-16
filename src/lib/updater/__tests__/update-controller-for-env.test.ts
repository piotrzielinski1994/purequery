import { readFileSync } from "node:fs";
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
  // R13 TC-011, AC-011, AC-012 - behavior + side-effect-contract: no host -> noop controller, no update command, one noop pick line.
  it("should use the noop controller, invoke no update command and write the no_tauri_host pick line if there is no Tauri host", async () => {
    const controller = createUpdateControllerForEnv();

    const update = await controller.check();

    expect(update).toBeNull();
    const updateCommands = invoke.mock.calls
      .map((call) => String(call[0]))
      .filter((command) => command.includes("update"));
    expect(updateCommands).toEqual([]);
    expect(logLines()).toEqual([
      {
        level: "info",
        message: "update: controller=noop reason=no_tauri_host",
      },
    ]);
  });
});

describe("update controller in a Tauri host", () => {
  // R13 TC-013, AC-011, AC-012 - side-effect-contract: the delta pick line, then each update line once
  // with the "update: " area prefix, no duplicate from a second logging layer.
  it("should write the delta pick line, then each update line once with the update: prefix if check, install and relaunch each run once", async () => {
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
      "update: controller=delta",
      "update: check available=true version=0.1.4",
      "update: install start version=0.1.4",
      "update: install done version=0.1.4",
      "update: relaunch version=0.1.4",
    ]);
    expect(linesMatching(/^update: /, "info")).toHaveLength(5);
    expectAreaPrefixed();
  });

  // R13 TC-013, AC-011, AC-012 - behavior + side-effect-contract: a failed install rejects and writes one update: error line.
  it("should write the delta pick line and one update: install failed error line and still reject if the install fails", async () => {
    host.isTauri = true;
    invoke.mockImplementation((command: string) =>
      command === "update_install"
        ? Promise.reject(new Error("disk full"))
        : Promise.resolve({ version: "0.1.4" }),
    );
    listen.mockResolvedValue(() => {});
    const controller = createUpdateControllerForEnv();

    const update = await controller.check();

    await expect(update?.downloadAndInstall(() => {})).rejects.toThrow(
      "disk full",
    );
    expect(logLines()).toEqual([
      { level: "info", message: "update: controller=delta" },
      { level: "info", message: "update: check available=true version=0.1.4" },
      { level: "info", message: "update: install start version=0.1.4" },
      {
        level: "error",
        message: 'update: install failed version=0.1.4 error="disk full"',
      },
    ]);
  });
});

describe("update controller for env source (R13 AC-010)", () => {
  // R13 TC-010, AC-010 - structure: the app module is one createTauriUpdateController call, none of the old glue.
  it("should hold one createTauriUpdateController call and none of the old update glue if pureui owns the controller", () => {
    const source = readFileSync(
      "src/lib/updater/update-controller-for-env.ts",
      "utf8",
    );

    expect(source.match(/createTauriUpdateController\(/g) ?? []).toHaveLength(
      1,
    );
    expect(source).not.toMatch(
      /createDeltaUpdateController|createNoopUpdateController|update_check|update_install|update-progress|logUpdate|isTauri\(\)/,
    );
  });
});
