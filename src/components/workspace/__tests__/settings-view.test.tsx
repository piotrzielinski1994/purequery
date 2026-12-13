import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { SettingsView } from "@/components/workspace/settings-view";
import { WorkspaceProvider } from "@/components/workspace/workspace-context";
import { createInMemorySettingsStore } from "@/lib/settings/in-memory-store";
import {
  DEFAULT_SETTINGS,
  type SettingsSection,
} from "@/lib/settings/settings";
import { SettingsProvider } from "@/lib/settings/settings-context";

async function renderSettings(section?: SettingsSection) {
  const store = createInMemorySettingsStore({
    ...DEFAULT_SETTINGS,
    settingsSection: section,
  });
  const result = render(
    <SettingsProvider store={store}>
      <WorkspaceProvider tree={[]}>
        <SettingsView />
      </WorkspaceProvider>
    </SettingsProvider>,
  );
  await screen.findByRole("tablist", { name: /settings sections/i });
  return { store, ...result };
}

describe("SettingsView sub-tabs", () => {
  it("should render a Theme / Row limit / Env / Shortcuts / Updates section tablist", async () => {
    await renderSettings();
    const tablist = screen.getByRole("tablist", { name: /settings sections/i });

    expect(
      within(tablist)
        .getAllByRole("tab")
        .map((tab) => tab.textContent),
    ).toEqual(["Theme", "Row limit", "Env", "Shortcuts", "Updates"]);
  });

  it("should show the Theme section by default and hide the Shortcuts body", async () => {
    await renderSettings();

    expect(screen.getByText(/choose the app appearance/i)).toBeInTheDocument();
    expect(screen.queryByText(/keyboard shortcuts/i)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Settings" }),
    ).not.toBeInTheDocument();
  });

  it("should switch to the Shortcuts section if its tab is clicked", async () => {
    const user = userEvent.setup();
    await renderSettings();
    await user.click(screen.getByRole("tab", { name: /shortcuts/i }));

    expect(screen.getByText(/keyboard shortcuts/i)).toBeInTheDocument();
    expect(
      screen.queryByText(/choose the app appearance/i),
    ).not.toBeInTheDocument();
  });

  it("should switch to the Row limit section if its tab is clicked", async () => {
    const user = userEvent.setup();
    const { store } = await renderSettings();
    await user.click(screen.getByRole("tab", { name: /row limit/i }));

    expect(
      screen.getByRole("spinbutton", { name: "Row limit" }),
    ).toBeInTheDocument();
    expect((await store.load()).settingsSection).toBe("row-limit");
  });

  it("should open on the persisted section", async () => {
    await renderSettings("shortcuts");
    expect(screen.getByText(/keyboard shortcuts/i)).toBeInTheDocument();
  });

  it("should persist the chosen section via the settings store", async () => {
    const user = userEvent.setup();
    const { store } = await renderSettings();
    await user.click(screen.getByRole("tab", { name: /^env$/i }));

    expect((await store.load()).settingsSection).toBe("env");
  });

  it("should fall back to Theme if the persisted section is invalid", async () => {
    await renderSettings("bogus" as SettingsSection);
    expect(screen.getByText(/choose the app appearance/i)).toBeInTheDocument();
  });
});
