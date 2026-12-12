import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  renderApp,
  waitForShell,
} from "@/components/workspace/__tests__/action-logging-harness";

vi.mock("@/lib/tauri", async () =>
  (await import("@/test/tauri-mock")).createTauriMock(),
);

const tab = (name: RegExp) =>
  within(screen.getAllByRole("tablist", { name: "Open tabs" })[0]).getByRole(
    "tab",
    { name },
  );

async function tableScene() {
  renderApp({ openTabIds: ["db-app", "tbl-users"], activeTabId: "tbl-users" });
  await waitForShell();
}

describe("settings tab", () => {
  it("should open settings as an active tab next to the open tabs if the palette command is picked", async () => {
    const user = userEvent.setup();
    await tableScene();

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    await user.click(screen.getByText("Open settings"));

    expect(tab(/settings/i)).toHaveAttribute("aria-selected", "true");
    expect(tab(/users/i)).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { name: /^theme$/i }),
    ).toBeInTheDocument();
  });

  it("should open one settings tab if Mod+, is pressed twice", async () => {
    await tableScene();

    fireEvent.keyDown(window, { key: ",", ctrlKey: true });
    fireEvent.keyDown(window, { key: ",", ctrlKey: true });

    expect(
      await screen.findByRole("heading", { name: /^theme$/i }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("tab", { name: /settings/i })).toHaveLength(1);
  });

  it("should return to the previous tab if the settings tab is closed", async () => {
    const user = userEvent.setup();
    await tableScene();
    fireEvent.keyDown(window, { key: ",", ctrlKey: true });
    await screen.findByRole("heading", { name: /^theme$/i });

    await user.click(screen.getByRole("button", { name: "Close Settings" }));

    expect(
      screen.queryByRole("heading", { name: /^theme$/i }),
    ).not.toBeInTheDocument();
    expect(tab(/users/i)).toHaveAttribute("aria-selected", "true");
  });
});
