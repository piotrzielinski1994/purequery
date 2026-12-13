import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  dbJson,
  folderJson,
  renderWorkspace,
  workspaceFiles,
} from "@/components/workspace/__tests__/dotenv-harness";
import { __resetInFlightConnects } from "@/components/workspace/use-connection";
import { setLogRedactions } from "@/lib/logging/redact";

vi.mock("@/lib/tauri", async () =>
  (await import("@/test/tauri-mock")).createTauriMock(),
);

vi.mock("sonner", () => ({
  Toaster: () => null,
  toast: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
    dismiss: vi.fn(),
  }),
}));

vi.mock("@/lib/logging/log", async () =>
  (await import("@/test/log-capture")).createLogModuleMock(),
);

vi.mock("@/lib/logging/redact", () => ({
  hasTauriHost: () => false,
  redact: (text: string) => text,
  setLogRedactions: vi.fn(),
}));

const lastRedactions = () => vi.mocked(setLogRedactions).mock.lastCall?.[0];

beforeEach(() => {
  vi.clearAllMocks();
  __resetInFlightConnects();
});

describe("log redactions follow the .env state (AC-014)", () => {
  // AC-014, TC-028 - side-effect-contract
  it("should register the root and folder .env values on load and the new root value after a Settings save", async () => {
    const user = userEvent.setup();
    const { workspaces } = renderWorkspace({
      files: {
        ".env": "R=root-value",
        "f/folder.json": folderJson("folder-f", "f"),
        "f/.env": "F=folder-value",
        "f/a.db.json": dbJson({ id: "db-a", name: "a" }),
      },
    });

    await waitFor(() =>
      expect(lastRedactions()).toEqual(["root-value", "folder-value"]),
    );

    await screen.findByRole("tree", { name: /navigator/i });
    fireEvent.keyDown(window, { key: ",", ctrlKey: true });
    await user.click(await screen.findByRole("tab", { name: /^env$/i }));
    const heading = await screen.findByRole("heading", {
      name: "Workspace .env",
    });
    const section = heading.closest("section") as HTMLElement;
    const value = within(section).getByDisplayValue("root-value");
    await user.clear(value);
    await user.type(value, "changed-value");
    await user.click(within(section).getByRole("button", { name: /^save$/i }));

    await waitFor(() =>
      expect(workspaceFiles(workspaces)[".env"]).toBe("R=changed-value"),
    );
    await waitFor(() =>
      expect(lastRedactions()).toEqual(["changed-value", "folder-value"]),
    );
  });
});
