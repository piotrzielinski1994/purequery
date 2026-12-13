import { EditorView } from "@codemirror/view";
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
import { connectDatabase, executeSql } from "@/lib/tauri";
import { clearLogLines, logLines } from "@/test/log-capture";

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

const SECRET = "S3CR3T";

async function rowMenu(name: string, item: RegExp) {
  fireEvent.contextMenu(await findRow(name));
  fireEvent.click(menuItem(item));
}

function inputs(scope: HTMLElement): HTMLInputElement[] {
  return within(scope)
    .getAllByRole("textbox")
    .filter((el): el is HTMLInputElement => el.tagName === "INPUT");
}

beforeEach(() => {
  vi.clearAllMocks();
  clearLogLines();
  __resetInFlightConnects();
  vi.mocked(executeSql).mockResolvedValue([
    {
      statement: "",
      columns: [],
      rows: [],
      rowsAffected: 0,
      returnsRows: true,
      message: "OK",
    },
  ]);
});

describe(".env values never reach a log line (AC-014)", () => {
  // AC-014, TC-028 - behavior (captured log output)
  it("should write no log line holding a .env value across connect, blocked connect, invalid port, Run, blocked Run, root save and folder edit", async () => {
    const user = userEvent.setup();
    const { container, workspaces } = renderWorkspace({
      files: {
        ".env": `P=${SECRET}\nBADPORT=${SECRET}`,
        "orders.db.json": dbJson({
          id: "db-orders",
          name: "orders",
          password: "{{process.env.P}}",
        }),
        "broken.db.json": dbJson({
          id: "db-broken",
          name: "broken",
          order: 1,
          password: "{{process.env.NOPE}}",
        }),
        "badport.db.json": dbJson({
          id: "db-badport",
          name: "badport",
          order: 2,
          port: "{{process.env.BADPORT}}",
        }),
        "billing/folder.json": folderJson("folder-billing", "billing", 3),
      },
    });

    await rowMenu("orders", /^connect$/i);
    await screen.findByRole("img", { name: "orders connected" });
    expect(connectDatabase).toHaveBeenCalledWith(
      "db-orders",
      expect.objectContaining({ password: SECRET }),
    );
    await rowMenu("broken", /^connect$/i);
    await screen.findByRole("img", { name: "broken error" });
    await rowMenu("badport", /^connect$/i);
    await screen.findByRole("img", { name: "badport error" });

    await user.click(await findRow("orders"));
    const view = await waitFor(() => {
      const editorEl = container.querySelector<HTMLElement>(".cm-editor");
      const found = editorEl ? EditorView.findFromDOM(editorEl) : null;
      if (!found) {
        throw new Error("live EditorView not found");
      }
      return found;
    });
    const run = async (text: string) => {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: text },
      });
      await user.click(screen.getByRole("button", { name: /^run$/i }));
    };
    await run("SELECT '{{process.env.P}}'");
    await waitFor(() =>
      expect(executeSql).toHaveBeenCalledWith(
        "db-orders",
        `SELECT '${SECRET}'`,
        expect.any(String),
      ),
    );
    await run("SELECT {{process.env.NOPE}}");
    await waitFor(() => expect(toast.warning).toHaveBeenCalled());

    fireEvent.keyDown(window, { key: ",", ctrlKey: true });
    await user.click(await screen.findByRole("tab", { name: /^env$/i }));
    const heading = await screen.findByRole("heading", {
      name: "Workspace .env",
    });
    const section = (heading.closest("section") ??
      heading.parentElement) as HTMLElement;
    await user.type(within(section).getAllByDisplayValue(SECRET)[0], "-2");
    await user.click(within(section).getByRole("button", { name: /^save$/i }));
    await waitFor(() =>
      expect(workspaceFiles(workspaces)[".env"]).toContain(`${SECRET}-2`),
    );

    await rowMenu("billing", /^edit \.env$/i);
    const pane = (await screen.findByRole("tab", { name: "Env" })).closest(
      '[aria-label="Pane"]',
    ) as HTMLElement;
    await user.type(inputs(pane).filter((input) => input.value === "")[0], "F");
    await user.type(
      inputs(pane).filter((input) => input.value === "")[0],
      `${SECRET}-f`,
    );
    await waitFor(() =>
      expect(workspaceFiles(workspaces)["billing/.env"]).toBe(`F=${SECRET}-f`),
    );

    expect(logLines().length).toBeGreaterThan(0);
    expect(logLines().filter((line) => line.message.includes(SECRET))).toEqual(
      [],
    );
  }, 30000);
});
