import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  dbJson,
  folderJson,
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

const BILLING_ENV =
  "K=v1\nX={{process.env.R}}\nY={{process.env.K}}\nZ={{process.env.NOPE}}";

const FILES: FileMap = {
  ".env": "# c\nR=r",
  "billing/folder.json": folderJson("folder-billing", "billing"),
  "billing/.env": BILLING_ENV,
  "billing/sub/folder.json": folderJson("folder-sub", "sub"),
  "billing/sub/.env": "S={{process.env.K}}",
  "billing/invoices.db.json": dbJson({ id: "db-invoices", name: "invoices" }),
};

function renderFolder(id: string) {
  return renderWorkspace({
    files: FILES,
    settings: {
      openTabIds: [id],
      activeTabId: id,
      expandedIds: ["folder-billing"],
    },
  });
}

const openTabs = () => screen.getAllByRole("tablist", { name: "Open tabs" })[0];

beforeEach(() => {
  vi.clearAllMocks();
  clearLogLines();
  __resetInFlightConnects();
});

describe(".env tokens in the folder Env grid", () => {
  it("should color a defined .env token amber and an undefined one red", async () => {
    renderFolder("folder-billing");

    expect(await screen.findByText("{{process.env.R}}")).toHaveClass(
      "text-amber-500",
    );
    expect(screen.getByText("{{process.env.NOPE}}")).toHaveClass(
      "text-red-500",
    );
  });

  it("should show the value in the hover card, copy it and say unresolved for an undefined key", async () => {
    const user = userEvent.setup();
    renderFolder("folder-billing");

    await user.hover(await screen.findByText("{{process.env.R}}"));
    expect(await screen.findByRole("textbox", { name: "Value" })).toHaveValue(
      "r",
    );
    await user.click(screen.getByRole("button", { name: "Copy value" }));
    expect(toast).toHaveBeenCalledWith("Copied to clipboard");

    await user.unhover(screen.getByText("{{process.env.R}}"));
    await user.hover(screen.getByText("{{process.env.NOPE}}"));
    expect(await screen.findByText("unresolved")).toBeInTheDocument();
  });

  it("should write an edited hover value to the root .env that provides the key and keep its comments", async () => {
    const user = userEvent.setup();
    const { workspaces } = renderFolder("folder-billing");

    await user.hover(await screen.findByText("{{process.env.R}}"));
    const value = await screen.findByRole("textbox", { name: "Value" });
    await user.clear(value);
    await user.type(value, "r2{Enter}");

    await waitFor(() =>
      expect(workspaceFiles(workspaces)[".env"]).toBe("# c\nR=r2"),
    );
    expect(
      linesMatching(/^workspace: dotenv set scope=root$/, "info"),
    ).toHaveLength(1);
  });

  it("should write an edited hover value to the folder .env that provides the key", async () => {
    const user = userEvent.setup();
    const { workspaces } = renderFolder("folder-sub");

    await user.hover(await screen.findByText("{{process.env.K}}"));
    const value = await screen.findByRole("textbox", { name: "Value" });
    await user.clear(value);
    await user.type(value, "v2{Enter}");

    await waitFor(() =>
      expect(workspaceFiles(workspaces)["billing/.env"]).toBe(
        BILLING_ENV.replace("K=v1", "K=v2"),
      ),
    );
    expect(toast).toHaveBeenCalledWith("Saved");
    expect(
      linesMatching(
        /^workspace: dotenv set scope=folder folder_id=folder-billing$/,
        "info",
      ),
    ).toHaveLength(1);
  });

  it("should open the providing folder tab from Go to source on a folder key", async () => {
    const user = userEvent.setup();
    renderFolder("folder-sub");

    await user.hover(await screen.findByText("{{process.env.K}}"));
    await user.click(
      await screen.findByRole("button", { name: "Go to source" }),
    );

    await waitFor(() =>
      expect(
        within(openTabs()).getByRole("tab", { name: /billing/ }),
      ).toHaveAttribute("aria-selected", "true"),
    );
    expect(await screen.findByDisplayValue("v1")).toBeInTheDocument();
  });

  it("should open Settings on the Env sub-tab from Go to source on a root key", async () => {
    const user = userEvent.setup();
    const { store } = renderFolder("folder-billing");

    await user.hover(await screen.findByText("{{process.env.R}}"));
    await user.click(
      await screen.findByRole("button", { name: "Go to source" }),
    );

    expect(await screen.findByRole("tab", { name: /^env$/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await waitFor(async () =>
      expect((await store.load()).settingsSection).toBe("env"),
    );
  });

  it("should offer process.env keys with their source after {{ in a value cell", async () => {
    renderFolder("folder-billing");

    const blank = (
      await screen.findAllByRole("textbox", { name: /^value \d+$/ })
    ).at(-1);
    if (!blank) {
      throw new Error("no blank value cell");
    }
    fireEvent.change(blank, { target: { value: "{{" } });

    const list = await screen.findByRole("listbox", {
      name: "Token suggestions",
    });
    expect(
      within(list).getByRole("option", { name: /process\.env\.R/ }),
    ).toHaveTextContent(".env");
    expect(
      within(list).getByRole("option", { name: /process\.env\.K/ }),
    ).toHaveTextContent("billing/.env");
  });
});
