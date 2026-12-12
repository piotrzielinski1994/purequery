import { EditorView } from "@codemirror/view";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  dbJson,
  renderWorkspace,
} from "@/components/workspace/__tests__/dotenv-harness";
import { __resetInFlightConnects } from "@/components/workspace/use-connection";
import { executeMongo, executeSql } from "@/lib/tauri";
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

const mockExecute = vi.mocked(executeSql);
const mockExecuteMongo = vi.mocked(executeMongo);

const OK_OUTCOME = [
  {
    statement: "",
    columns: [],
    rows: [],
    rowsAffected: 0,
    returnsRows: false,
    message: "OK",
  },
];

function liveView(container: HTMLElement): EditorView {
  const editorEl = container.querySelector<HTMLElement>(".cm-editor");
  const view = editorEl ? EditorView.findFromDOM(editorEl) : null;
  if (!view) {
    throw new Error("live EditorView not found");
  }
  return view;
}

async function runText(container: HTMLElement, name: string, text: string) {
  const user = userEvent.setup();
  await screen.findByRole("img", { name: `${name} connected` });
  const view = liveView(container);
  view.dispatch({
    changes: { from: 0, to: view.state.doc.length, insert: text },
  });
  await user.click(screen.getByRole("button", { name: /^run$/i }));
}

function sqlWorkspace(env: string, fields: Record<string, unknown> = {}) {
  return renderWorkspace({
    files: {
      ".env": env,
      "orders.db.json": dbJson({ id: "db-orders", name: "orders", ...fields }),
    },
    settings: { openTabIds: ["db-orders"], activeTabId: "db-orders" },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  clearLogLines();
  __resetInFlightConnects();
  mockExecute.mockResolvedValue(OK_OUTCOME);
  mockExecuteMongo.mockResolvedValue(OK_OUTCOME);
});

describe("Run substitutes env tokens (AC-007)", () => {
  // AC-007, TC-015 - side-effect-contract (the sent statement)
  it("should send the SQL with the env token and the variable substituted if both are defined", async () => {
    const { container } = sqlWorkspace("T='a'", {
      variables: [{ name: "n", value: "1" }],
    });

    await runText(container, "orders", "SELECT {{process.env.T}}, {{n}}");

    await waitFor(() =>
      expect(mockExecute).toHaveBeenCalledWith(
        "db-orders",
        "SELECT a, 1",
        expect.any(String),
      ),
    );
  });

  // AC-007, TC-015 - side-effect-contract (the sent command)
  it("should send the Mongo command with the env token substituted if the key is defined", async () => {
    const { container } = renderWorkspace({
      files: {
        ".env": "T=a",
        "m.db.json": dbJson({
          id: "db-m",
          name: "m",
          engine: "mongodb",
          port: 27017,
          database: "m",
          user: "",
          password: "",
        }),
      },
      settings: { openTabIds: ["db-m"], activeTabId: "db-m" },
    });

    await runText(container, "m", 'db.c.find({"t":"{{process.env.T}}"})');

    await waitFor(() =>
      expect(mockExecuteMongo).toHaveBeenCalledWith(
        "db-m",
        'db.c.find({"t":"a"})',
        expect.any(String),
      ),
    );
  });

  // AC-007, TC-017 (edge) - behavior
  it("should block a read-only database Run as a write if the env token resolves to a write statement", async () => {
    const { container } = sqlWorkspace("W=DELETE FROM t", { readOnly: true });

    await runText(container, "orders", "{{process.env.W}}");

    await waitFor(() =>
      expect(toast.warning).toHaveBeenCalledWith(
        expect.stringMatching(/read-only/i),
        expect.anything(),
      ),
    );
    expect(mockExecute).not.toHaveBeenCalled();
  });
});

describe("Run blocked by undefined tokens (AC-008)", () => {
  // AC-008, TC-018 - behavior
  it("should send nothing and report both kinds in one toast, one History line and one warn line if a variable and an env key are undefined", async () => {
    const { container } = sqlWorkspace("OTHER=1");

    await runText(container, "orders", "SELECT {{x}}, {{process.env.K}}");

    const text = "Undefined variable(s): x; Undefined .env key(s): K";
    await waitFor(() =>
      expect(toast.warning).toHaveBeenCalledWith(
        text,
        expect.objectContaining({ duration: Number.POSITIVE_INFINITY }),
      ),
    );
    expect(toast.warning).toHaveBeenCalledTimes(1);
    expect(mockExecute).not.toHaveBeenCalled();
    const history = await screen.findByRole("list", { name: /query history/i });
    expect(history).toHaveTextContent(text);
    expect(
      linesMatching(
        /^sql: run blocked missing_vars=1 missing_env=1 database_id=db-orders$/,
        "warn",
      ),
    ).toHaveLength(1);
  });

  // AC-008, TC-018 - behavior
  it("should name only the env key in the toast if only the env key is undefined", async () => {
    const { container } = sqlWorkspace("OTHER=1", {
      variables: [{ name: "x", value: "1" }],
    });

    await runText(container, "orders", "SELECT {{x}}, {{process.env.K}}");

    await waitFor(() =>
      expect(toast.warning).toHaveBeenCalledWith(
        "Undefined .env key(s): K",
        expect.anything(),
      ),
    );
    expect(mockExecute).not.toHaveBeenCalled();
  });
});
