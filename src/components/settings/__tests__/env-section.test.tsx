import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  dbJson,
  renderWorkspace,
  workspaceFiles,
} from "@/components/workspace/__tests__/dotenv-harness";
import { __resetInFlightConnects } from "@/components/workspace/use-connection";
import { clearLogLines, linesMatching } from "@/test/log-capture";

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

const DB = dbJson({ id: "db-orders", name: "orders" });

async function openSettings() {
  await screen.findByRole("tree", { name: /navigator/i });
  fireEvent.keyDown(window, { key: ",", ctrlKey: true });
  fireEvent.mouseDown(await screen.findByRole("tab", { name: /^env$/i }));
}

async function envSection(): Promise<HTMLElement> {
  return screen.findByRole("tabpanel", { name: /^env$/i });
}

function inputs(section: HTMLElement): HTMLInputElement[] {
  return within(section)
    .getAllByRole("textbox")
    .filter((el): el is HTMLInputElement => el.tagName === "INPUT");
}

const settingsTab = () =>
  within(screen.getAllByRole("tablist", { name: "Open tabs" })[0]).getByRole(
    "tab",
    { name: /settings/i },
  );

const pressSave = () => fireEvent.keyDown(window, { key: "s", ctrlKey: true });

beforeEach(() => {
  vi.clearAllMocks();
  clearLogLines();
  __resetInFlightConnects();
});

describe("Settings Env grid (AC-010)", () => {
  // AC-010, TC-020 - behavior (persisted data + UI state)
  it("should seed the grid from the root .env, mark the Settings tab dirty on a change and write KEY=value lines without comments on Mod+S", async () => {
    const user = userEvent.setup();
    const { workspaces } = renderWorkspace({
      files: { ".env": "# c\nK=1", "orders.db.json": DB },
    });

    await openSettings();
    const section = await envSection();

    expect(inputs(section).map((input) => input.value)).toEqual([
      "K",
      "1",
      "",
      "",
    ]);
    expect(settingsTab()).not.toHaveAttribute("aria-description");
    expect(
      within(section).queryByRole("button", { name: /^save$/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Workspace .env" }),
    ).not.toBeInTheDocument();

    const value = within(section).getByDisplayValue("1");
    await user.clear(value);
    await user.type(value, "2");
    expect(settingsTab()).toHaveAttribute(
      "aria-description",
      "Unsaved changes",
    );
    expect(workspaceFiles(workspaces)[".env"]).toBe("# c\nK=1");

    pressSave();

    await waitFor(() => expect(workspaceFiles(workspaces)[".env"]).toBe("K=2"));
    await waitFor(() =>
      expect(settingsTab()).not.toHaveAttribute("aria-description"),
    );
    expect(toast).toHaveBeenCalledWith("Saved");
    expect(
      linesMatching(/^workspace: dotenv save scope=root keys=1$/, "info"),
    ).toHaveLength(1);
  });

  // AC-010, TC-021 (negative) - behavior
  it("should keep the rows and the dirty mark, toast and log an error if writing the root .env fails", async () => {
    const user = userEvent.setup();
    renderWorkspace({
      files: { ".env": "K=1", "orders.db.json": DB },
      wrapFs: (fs) =>
        ({
          ...fs,
          writeEnv: () =>
            Promise.resolve({ ok: false as const, error: "EACCES" }),
        }) as typeof fs,
    });

    await openSettings();
    const section = await envSection();
    const value = within(section).getByDisplayValue("1");
    await user.clear(value);
    await user.type(value, "2");
    pressSave();

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Failed to save .env"),
    );
    expect(within(section).getByDisplayValue("2")).toBeInTheDocument();
    expect(settingsTab()).toHaveAttribute(
      "aria-description",
      "Unsaved changes",
    );
    expect(
      linesMatching(/^workspace: dotenv save failed scope=root/, "error"),
    ).toHaveLength(1);
  });

  // AC-010, TC-022 (edge) - behavior (persisted data)
  it("should show no grid without a workspace and, with a workspace lacking .env, show only the blank row and create the .env on Mod+S", async () => {
    const user = userEvent.setup();
    const empty = renderWorkspace({ noWorkspace: true });
    await openSettings();
    expect(
      within(await envSection()).queryByRole("textbox"),
    ).not.toBeInTheDocument();
    empty.unmount();

    const { workspaces } = renderWorkspace({ files: { "orders.db.json": DB } });

    await openSettings();
    const section = await envSection();

    expect(inputs(section).map((input) => input.value)).toEqual(["", ""]);
    expect(settingsTab()).not.toHaveAttribute("aria-description");

    await user.type(inputs(section)[0], "K");
    const [materializedValue] = inputs(section).filter(
      (input) => input.value === "",
    );
    await user.type(materializedValue, "v");
    pressSave();

    await waitFor(() => expect(workspaceFiles(workspaces)[".env"]).toBe("K=v"));
  });

  // AC-010 - behavior (close confirm)
  it("should ask before closing a dirty Settings tab and write the .env if Save is picked", async () => {
    const user = userEvent.setup();
    const { workspaces } = renderWorkspace({
      files: { ".env": "K=1", "orders.db.json": DB },
    });

    await openSettings();
    const section = await envSection();
    const value = within(section).getByDisplayValue("1");
    await user.clear(value);
    await user.type(value, "2");

    await user.click(screen.getByRole("button", { name: "Close Settings" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Unsaved changes",
    });
    expect(dialog).toHaveTextContent("Settings has unsaved changes.");
    expect(workspaceFiles(workspaces)[".env"]).toBe("K=1");

    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(workspaceFiles(workspaces)[".env"]).toBe("K=2"));
    expect(
      screen.queryByRole("button", { name: "Close Settings" }),
    ).not.toBeInTheDocument();
  });

  // AC-010 - behavior (close confirm)
  it("should close a dirty Settings tab without writing if Discard is picked", async () => {
    const user = userEvent.setup();
    const { workspaces } = renderWorkspace({
      files: { ".env": "K=1", "orders.db.json": DB },
    });

    await openSettings();
    const section = await envSection();
    const value = within(section).getByDisplayValue("1");
    await user.clear(value);
    await user.type(value, "2");

    await user.click(screen.getByRole("button", { name: "Close Settings" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Unsaved changes",
    });
    await user.click(within(dialog).getByRole("button", { name: "Discard" }));

    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Close Settings" }),
      ).not.toBeInTheDocument(),
    );
    expect(workspaceFiles(workspaces)[".env"]).toBe("K=1");
  });
});

describe("Settings Env with an unreadable workspace (AC-010)", () => {
  // AC-010 (negative) - behavior (persisted data + UI state)
  it("should show a note and leave the root .env untouched on Mod+S if the workspace folder could not be read", async () => {
    const user = userEvent.setup();
    const { workspaces } = renderWorkspace({
      files: { ".env": "K=kept" },
      wrapFs: (fs) => ({
        ...fs,
        readWorkspace: () => Promise.resolve({ ok: false, error: "denied" }),
      }),
    });

    await openSettings();
    const section = await envSection();
    await user.type(inputs(section)[0], "N");
    pressSave();

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(within(section).getByText(/could not be read/i)).toBeVisible();
    expect(workspaceFiles(workspaces)[".env"]).toBe("K=kept");
  });
});
