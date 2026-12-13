import {
  type UpdateController,
  type UpdateInfo,
  UpdatesSection,
} from "@pziel/pureui";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSonnerUpdateToastSink } from "@/lib/updater/update-toast-sink";

// R18 consume-integration: purequery no longer owns UpdatesSection - it renders
// the hoisted pureui section wired with its REAL sonner sink
// (createSonnerUpdateToastSink, untouched) plus the two one-shot messages routed
// { info: toast, error: toast.error } so the FAILED message stays error-styled.
// sonner is the observable boundary (mocked); the controller + version source are
// injected as props from the SettingsPage call site (useUpdater()).

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    error: vi.fn(),
    success: vi.fn(),
    loading: vi.fn(),
    dismiss: vi.fn(),
  }),
}));

const mockToast = vi.mocked(toast);

function makeUpdate(version = "0.2.0"): UpdateInfo {
  return {
    version,
    downloadAndInstall: vi.fn(async () => {}),
    relaunch: vi.fn(async () => {}),
  };
}

function renderSection(opts: {
  check: () => Promise<UpdateInfo | null>;
  version?: string;
}): { controller: UpdateController & { check: ReturnType<typeof vi.fn> } } {
  const controller = { check: vi.fn(opts.check) };
  render(
    <UpdatesSection
      controller={controller}
      getVersion={async () => opts.version ?? "1.2.3"}
      sink={createSonnerUpdateToastSink()}
      notify={{ info: toast, error: toast.error }}
    />,
  );
  return { controller };
}

describe("UpdatesSection (purequery consume)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // side-effect-contract (TC-010): a manual check that finds an update drives the
  // update toast through the sonner sink (message carries the version)
  it("should show the update toast if the manual check finds an available update", async () => {
    const user = userEvent.setup();
    renderSection({ check: async () => makeUpdate("0.2.0") });

    const button = await screen.findByRole("button", {
      name: /check for updates/i,
    });
    await user.click(button);

    await waitFor(() => {
      expect(
        mockToast.mock.calls.some((c) => /0\.2\.0/.test(String(c[0]))),
      ).toBe(true);
    });
  });
});
