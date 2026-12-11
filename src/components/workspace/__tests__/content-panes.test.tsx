import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  adminDb,
  fixtureTree,
  scratchDb,
} from "@/components/workspace/__tests__/fixtures";
import { WorkspaceProvider } from "@/components/workspace/workspace-context";
import { WorkspaceLayout } from "@/components/workspace/workspace-layout";

vi.mock("@/lib/tauri", () => ({
  connectDatabase: vi.fn(() => Promise.resolve({ tables: [], views: [] })),
  fetchSchema: vi.fn(() => Promise.resolve([])),
  disconnectDatabase: vi.fn(() => Promise.resolve()),
  cancelConnect: vi.fn(() => Promise.resolve()),
  fetchTable: vi.fn(() => new Promise(() => {})),
  countTable: vi.fn(() => Promise.resolve(0)),
  applyRowMutations: vi.fn(() => Promise.resolve(0)),
  transactionState: vi.fn(() => Promise.resolve(false)),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
  Toaster: () => null,
}));

function renderLayout() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <WorkspaceProvider
        tree={fixtureTree}
        initialActiveTabId={scratchDb.id}
        initialOpenTabIds={[adminDb.id, scratchDb.id]}
      >
        <WorkspaceLayout />
      </WorkspaceProvider>
    </QueryClientProvider>,
  );
}

const panes = () => screen.getAllByRole("region", { name: "Pane" });
const tabNames = (pane: HTMLElement) =>
  within(pane)
    .getAllByRole("tab")
    .filter((tab) => tab.closest('[aria-label="Open tabs"]'))
    .map((tab) => tab.textContent);
const press = (init: KeyboardEventInit) =>
  fireEvent.keyDown(window, { ctrlKey: true, altKey: true, ...init });

beforeEach(() => {
  vi.clearAllMocks();
});

describe("content panes", () => {
  it("should split the focused pane right with its active tab", () => {
    renderLayout();
    press({ key: "\\", code: "Backslash" });

    expect(panes()).toHaveLength(2);
    expect(tabNames(panes()[0])).toEqual([adminDb.name, scratchDb.name]);
    expect(tabNames(panes()[1])).toEqual([scratchDb.name]);
  });

  it("should close the pane the focus moved to", () => {
    renderLayout();
    press({ key: "|", code: "Backslash", shiftKey: true });
    press({ key: "ArrowUp" });
    press({ key: "W", code: "KeyW", shiftKey: true });

    expect(panes()).toHaveLength(1);
    expect(tabNames(panes()[0])).toEqual([scratchDb.name]);
  });

  it("should remove a pane when its last tab is closed", async () => {
    const user = userEvent.setup();
    renderLayout();
    press({ key: "\\", code: "Backslash" });

    await user.click(
      within(panes()[1]).getByRole("button", {
        name: `Close ${scratchDb.name}`,
      }),
    );

    expect(panes()).toHaveLength(1);
    expect(tabNames(panes()[0])).toEqual([adminDb.name, scratchDb.name]);
  });
});
