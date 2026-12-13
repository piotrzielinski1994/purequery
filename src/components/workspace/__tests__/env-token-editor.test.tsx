import { CompletionContext } from "@codemirror/autocomplete";
import { EditorView } from "@codemirror/view";
import { fireEvent, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  dbJson,
  folderJson,
  renderWorkspace,
} from "@/components/workspace/__tests__/dotenv-harness";
import { envTooltipDom } from "@/components/workspace/sql-editor";
import { __resetInFlightConnects } from "@/components/workspace/use-connection";
import {
  deserialize,
  type FileMap,
  MANIFEST,
} from "@/lib/workspace/disk-format";
import { effectiveEnv } from "@/lib/workspace/dotenv";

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

const FILES: FileMap = {
  ".env": "R=r",
  "analytics/folder.json": folderJson("folder-analytics", "analytics"),
  "analytics/.env": "K=v1",
  "analytics/reports.db.json": dbJson({ id: "db-reports", name: "reports" }),
};

function renderEditor() {
  return renderWorkspace({
    files: FILES,
    settings: {
      expandedIds: ["folder-analytics"],
      openTabIds: ["db-reports"],
      activeTabId: "db-reports",
    },
  });
}

async function liveView(container: HTMLElement): Promise<EditorView> {
  return waitFor(() => {
    const editorEl = container.querySelector<HTMLElement>(".cm-editor");
    const view = editorEl ? EditorView.findFromDOM(editorEl) : null;
    if (!view) {
      throw new Error("live EditorView not found");
    }
    return view;
  });
}

function setDoc(view: EditorView, text: string) {
  view.dispatch({
    changes: { from: 0, to: view.state.doc.length, insert: text },
    selection: { anchor: text.length },
  });
}

async function completionsAt(view: EditorView) {
  const state = view.state;
  const sources = state.languageDataAt<(ctx: CompletionContext) => unknown>(
    "autocomplete",
    state.doc.length,
  );
  const ctx = new CompletionContext(state, state.doc.length, true);
  const results = (await Promise.all(
    sources.map((source) => source(ctx)),
  )) as ({ options: { label: string; detail?: string }[] } | null)[];
  return results.flatMap((result) => result?.options ?? []);
}

beforeEach(() => {
  vi.clearAllMocks();
  __resetInFlightConnects();
});

describe("env tokens in the SQL editor (AC-009)", () => {
  // AC-009, TC-019 - behavior (decoration classes)
  it("should mark a defined env token with the amber .env class and an undefined one with the undefined class", async () => {
    const { container } = renderEditor();
    const view = await liveView(container);

    setDoc(view, "SELECT {{process.env.K}}");
    await waitFor(() =>
      expect(container.querySelector(".cm-purequery-dotenv")).not.toBeNull(),
    );
    expect(
      container.querySelector(".cm-purequery-variable-undefined"),
    ).toBeNull();

    setDoc(view, "SELECT {{process.env.NOPE}}");
    await waitFor(() =>
      expect(
        container.querySelector(".cm-purequery-variable-undefined"),
      ).not.toBeNull(),
    );
    expect(container.querySelector(".cm-purequery-dotenv")).toBeNull();
  });

  // AC-009, TC-019 - behavior (completion options)
  it("should offer process.env.<KEY> for every effective key with its source after {{", async () => {
    const { container } = renderEditor();
    const view = await liveView(container);

    setDoc(view, "SELECT {{");
    const options = await completionsAt(view);

    expect(
      options.find((option) => option.label === "process.env.K")?.detail,
    ).toBe("analytics/.env");
    expect(
      options.find((option) => option.label === "process.env.K"),
    ).toMatchObject({ type: "dotenv" });
    expect(
      options.find((option) => option.label === "process.env.R")?.detail,
    ).toBe(".env");
  });

  // AC-009, TC-019 - behavior (hover popup content)
  it("should show an editable value, Copy and Go to source in the hover popup of a defined token", () => {
    const loaded = deserialize({
      [MANIFEST]: JSON.stringify({ schemaVersion: 1, name: "W" }),
      ...FILES,
    });
    if (!loaded.ok) {
      throw new Error(loaded.error);
    }
    const env = effectiveEnv(loaded.tree, FILES[".env"], "db-reports");

    const onSetValue = vi.fn();
    const onReveal = vi.fn();
    const dom = envTooltipDom("K", env, { onSetValue, onReveal });
    const input = dom.querySelector<HTMLInputElement>(
      'input[aria-label="Value"]',
    );
    if (!input) {
      throw new Error("no Value input");
    }

    expect(input.value).toBe("v1");
    expect(dom.querySelector('[aria-label="Copy value"]')).not.toBeNull();
    fireEvent.mouseDown(
      dom.querySelector('[aria-label="Go to source"]') as Element,
    );
    expect(onReveal).toHaveBeenCalledWith({
      key: "K",
      folderId: "folder-analytics",
    });
    fireEvent.change(input, { target: { value: "v2" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSetValue).toHaveBeenCalledWith(
      { key: "K", folderId: "folder-analytics" },
      "v2",
    );
    expect(
      envTooltipDom("NOPE", env, { onSetValue, onReveal }).textContent,
    ).toBe("unresolved");
  });
});
