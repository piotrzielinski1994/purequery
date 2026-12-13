import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  dbJson,
  findRow,
  folderJson,
  menuItem,
  renderWorkspace,
  workspaceFiles,
} from "@/components/workspace/__tests__/dotenv-harness";
import { __resetInFlightConnects } from "@/components/workspace/use-connection";
import type { FileMap } from "@/lib/workspace/disk-format";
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

const BASE: FileMap = {
  "billing/folder.json": folderJson("folder-billing", "billing"),
  "billing/invoices.db.json": dbJson({ id: "db-invoices", name: "invoices" }),
  "orders.db.json": dbJson({ id: "db-orders", name: "orders", order: 1 }),
};

const panes = () => screen.getAllByRole("region", { name: "Pane" });

function envPane(): HTMLElement {
  return screen
    .getByRole("tab", { name: "Env" })
    .closest('[aria-label="Pane"]') as HTMLElement;
}

function gridInputs(): HTMLInputElement[] {
  return within(envPane())
    .getAllByRole("textbox")
    .filter((el): el is HTMLInputElement => el.tagName === "INPUT");
}

const empties = () => gridInputs().filter((input) => input.value === "");

const billingTab = () =>
  within(screen.getAllByRole("tablist", { name: "Open tabs" })[0]).getByRole(
    "tab",
    { name: /billing/ },
  );

const pressSave = () => fireEvent.keyDown(window, { key: "s", ctrlKey: true });

async function openFolderEnv() {
  fireEvent.contextMenu(await findRow("billing"));
  fireEvent.click(menuItem(/^edit \.env$/i));
  await screen.findByRole("tab", { name: "Env" });
}

beforeEach(() => {
  vi.clearAllMocks();
  clearLogLines();
  __resetInFlightConnects();
});

describe("folder Env tab (AC-011)", () => {
  // AC-011, AC-012, TC-023 - behavior (persisted data)
  it("should open the folder tab from Edit .env, buffer grid edits until Mod+S writes the folder .env and remove the file when the last key is deleted and saved", async () => {
    const user = userEvent.setup();
    const { workspaces } = renderWorkspace({ files: BASE });

    await openFolderEnv();

    const openTabs = screen.getAllByRole("tablist", { name: "Open tabs" })[0];
    expect(
      within(openTabs).getByRole("tab", { name: /billing/ }),
    ).toHaveAttribute("aria-selected", "true");
    expect(empties()).toHaveLength(2);

    await user.type(empties()[0], "K");
    await user.type(empties()[0], "v");

    expect(empties()).toHaveLength(2);
    expect(billingTab()).toHaveAttribute("aria-description", "Unsaved changes");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(workspaceFiles(workspaces)).not.toHaveProperty("billing/.env");

    pressSave();

    await waitFor(() =>
      expect(workspaceFiles(workspaces)["billing/.env"]).toBe("K=v"),
    );
    expect(billingTab()).not.toHaveAttribute("aria-description");
    expect(toast).toHaveBeenCalledWith("Saved");
    expect(
      linesMatching(
        /^workspace: dotenv save scope=folder folder_id=folder-billing keys=1$/,
        "info",
      ),
    ).toHaveLength(1);

    await user.click(
      within(envPane()).getByRole("button", { name: "Remove K" }),
    );
    pressSave();

    await waitFor(() =>
      expect(workspaceFiles(workspaces)).not.toHaveProperty("billing/.env"),
    );
  });

  // AC-011, TC-024 (edge) - behavior (persisted data)
  it("should leave an existing folder .env with comments untouched until the first save and then write KEY=value lines only", async () => {
    const user = userEvent.setup();
    const { workspaces } = renderWorkspace({
      files: { ...BASE, "billing/.env": "# c\nK=v" },
    });

    await openFolderEnv();

    expect(within(envPane()).getByDisplayValue("K")).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(workspaceFiles(workspaces)["billing/.env"]).toBe("# c\nK=v");

    const value = within(envPane()).getByDisplayValue("v");
    await user.clear(value);
    await user.type(value, "v2");
    expect(workspaceFiles(workspaces)["billing/.env"]).toBe("# c\nK=v");
    pressSave();

    await waitFor(() =>
      expect(workspaceFiles(workspaces)["billing/.env"]).toBe("K=v2"),
    );
  });

  // AC-011, TC-025 (edge) - behavior
  it("should restore an open folder tab on launch, show it in a split pane and remove it on close", async () => {
    const user = userEvent.setup();
    renderWorkspace({
      files: BASE,
      settings: {
        openTabIds: ["db-orders", "folder-billing"],
        activeTabId: "folder-billing",
      },
    });

    expect(await screen.findByRole("tab", { name: "Env" })).toBeInTheDocument();

    fireEvent.keyDown(window, {
      key: "\\",
      code: "Backslash",
      ctrlKey: true,
      altKey: true,
    });

    await waitFor(() => expect(panes()).toHaveLength(2));
    expect(
      within(panes()[1]).getByRole("tab", { name: "Env" }),
    ).toBeInTheDocument();

    await user.click(
      within(panes()[1]).getByRole("button", { name: "Close billing" }),
    );

    await waitFor(() =>
      expect(
        screen.queryByRole("tab", { name: "Env" }),
      ).not.toBeInTheDocument(),
    );
  });
});

describe("folder Env tab close confirm (AC-011)", () => {
  // AC-011 - behavior (close confirm)
  it("should ask before closing a dirty folder tab, keep it open on Cancel and close it without writing on Discard", async () => {
    const user = userEvent.setup();
    const { workspaces } = renderWorkspace({ files: BASE });

    await openFolderEnv();
    await user.type(empties()[0], "K");

    await user.click(screen.getByRole("button", { name: "Close billing" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Unsaved changes",
    });
    expect(dialog).toHaveTextContent("billing has unsaved changes.");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(billingTab()).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Close billing" }));
    await user.click(
      within(
        await screen.findByRole("dialog", { name: "Unsaved changes" }),
      ).getByRole("button", { name: "Discard" }),
    );

    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Close billing" }),
      ).not.toBeInTheDocument(),
    );
    expect(workspaceFiles(workspaces)).not.toHaveProperty("billing/.env");
  });
});

describe("close others / close all with a dirty folder tab (AC-011)", () => {
  // AC-011 - behavior (close confirm)
  it("should count the dirty tabs in the confirm of Close other tabs and Close all", async () => {
    const user = userEvent.setup();
    renderWorkspace({
      files: BASE,
      settings: { openTabIds: ["db-orders"], activeTabId: "db-orders" },
    });

    await openFolderEnv();
    await user.type(empties()[0], "K");

    const ordersTab = within(
      screen.getAllByRole("tablist", { name: "Open tabs" })[0],
    ).getByRole("tab", { name: /orders/ });
    fireEvent.contextMenu(ordersTab);
    fireEvent.click(menuItem("Close other tabs"));
    const others = await screen.findByRole("dialog", {
      name: "Unsaved changes",
    });
    expect(others).toHaveTextContent("1 other open tab has unsaved changes.");
    await user.click(within(others).getByRole("button", { name: "Cancel" }));

    fireEvent.contextMenu(ordersTab);
    fireEvent.click(menuItem("Close all"));
    const all = await screen.findByRole("dialog", { name: "Unsaved changes" });
    expect(all).toHaveTextContent("1 open tabs have unsaved changes.");
  });
});

describe("folder Env tab over a stray .env (AC-012)", () => {
  // AC-012 (edge) - behavior (persisted data)
  it("should show the keys of a .env in a directory without folder.json and keep them on the first save", async () => {
    const user = userEvent.setup();
    const { workspaces } = renderWorkspace({
      files: {
        "loose/.env": "L=l",
        "loose/x.db.json": dbJson({ id: "db-loose", name: "loose_db" }),
      },
    });

    fireEvent.contextMenu(await findRow("loose"));
    fireEvent.click(menuItem(/^edit \.env$/i));
    await screen.findByRole("tab", { name: "Env" });

    expect(gridInputs().map((input) => input.value)).toEqual([
      "L",
      "l",
      "",
      "",
    ]);

    await user.type(empties()[0], "K");
    await user.type(empties()[0], "v");
    pressSave();

    await waitFor(() =>
      expect(workspaceFiles(workspaces)["loose/.env"]).toBe("L=l\nK=v"),
    );
  });
});
