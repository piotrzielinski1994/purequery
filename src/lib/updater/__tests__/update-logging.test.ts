import type { UpdateControllerDeps } from "@pziel/pureui";
import { beforeEach, describe, expect, it, vi } from "vitest";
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
    const deps: UpdateControllerDeps = {
      check: vi.fn(() =>
        Promise.resolve({ version: "1.2.3", downloadAndInstall }),
      ),
      relaunch: vi.fn(() => Promise.resolve()),
    };

    const logged = withUpdateLogging(deps);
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
});
