import type { UpdateController } from "@pziel/pureui";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createDeltaUpdateController,
  type DeltaUpdateDeps,
} from "@/lib/updater/delta-controller";
import { withUpdateLogging } from "@/lib/updater/update-logging";
import {
  clearLogLines,
  expectAreaPrefixed,
  linesMatching,
  logLines,
} from "@/test/log-capture";

vi.mock("@/lib/logging/log", async () =>
  (await import("@/test/log-capture")).createLogModuleMock(),
);

beforeEach(() => {
  clearLogLines();
});

describe("withUpdateLogging", () => {
  // AC-020, AC-022, TC-023 - behavior: a check that finds an update logs the check and the
  // available version; a failing install logs an error line and still rejects to the caller.
  it("should log the available version and then an error line if the install of a found update fails", async () => {
    const downloadAndInstall = vi.fn(() =>
      Promise.reject(new Error("signature mismatch")),
    );
    const controller: UpdateController = {
      check: vi.fn(() =>
        Promise.resolve({
          version: "1.2.3",
          downloadAndInstall,
          relaunch: vi.fn(() => Promise.resolve()),
        }),
      ),
    };

    const logged = withUpdateLogging(controller);
    const update = await logged.check();

    expect(update?.version).toBe("1.2.3");
    await expect(update?.downloadAndInstall(() => {})).rejects.toThrow(
      "signature mismatch",
    );

    expect(linesMatching(/^update: check\b/, "info")).toHaveLength(1);
    expect(
      linesMatching(/^update: available version=1\.2\.3\b/, "info"),
    ).toHaveLength(1);
    const errors = linesMatching(/^update: .*signature mismatch/, "error");
    expect(errors).toHaveLength(1);
    const messages = logLines().map((line) => line.message);
    expect(
      messages.findIndex((m) => m.startsWith("update: available")),
    ).toBeLessThan(messages.indexOf(errors[0].message));
    expectAreaPrefixed();
  });

  // TC-018, AC-013 - side-effect-contract: over the delta controller, a check, a miss-free install, a failing install and a relaunch each write today's update: line exactly once.
  it("should write each of today's update lines once if check, install, failing install and relaunch each run once", async () => {
    let failInstall = false;
    let offer: { version: string } | null = null;
    const deps: DeltaUpdateDeps = {
      check: () => Promise.resolve(offer),
      install: async () => {
        if (failInstall) {
          throw new Error("disk full");
        }
      },
      relaunch: () => Promise.resolve(),
      listenProgress: () => Promise.resolve(() => {}),
    };
    const logged = withUpdateLogging(createDeltaUpdateController(deps));

    expect(await logged.check()).toBeNull();
    offer = { version: "0.1.4" };
    const update = await logged.check();
    await update?.downloadAndInstall(() => {});
    failInstall = true;
    await expect(update?.downloadAndInstall(() => {})).rejects.toThrow(
      "disk full",
    );
    await update?.relaunch();

    expect(linesMatching(/^update: check\b/, "info")).toHaveLength(2);
    expect(linesMatching(/^update: none\b/, "info")).toHaveLength(1);
    expect(
      linesMatching(/^update: available version=0\.1\.4$/, "info"),
    ).toHaveLength(1);
    expect(
      linesMatching(/^update: install start version=0\.1\.4$/, "info"),
    ).toHaveLength(2);
    expect(
      linesMatching(/^update: install failed\b.*disk full/, "error"),
    ).toHaveLength(1);
    expect(linesMatching(/^update: relaunch\b/, "info")).toHaveLength(1);
    expect(linesMatching(/^update: /, "warn")).toHaveLength(0);
    expectAreaPrefixed();
  });
});
