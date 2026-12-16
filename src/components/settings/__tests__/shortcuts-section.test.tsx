import { ShortcutsSection } from "@pziel/pureui";
import { formatForDisplay, HotkeysProvider } from "@tanstack/react-hotkeys";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createInMemorySettingsStore } from "@/lib/settings/in-memory-store";
import { DEFAULT_SETTINGS, type Settings } from "@/lib/settings/settings";
import { SettingsProvider, useSettings } from "@/lib/settings/settings-context";
import { SHORTCUT_ACTIONS, type ShortcutScope } from "@/lib/shortcuts/registry";
import { findConflict, resolveShortcuts } from "@/lib/shortcuts/resolve";

const SCOPE_LABELS: Record<ShortcutScope, string> = {
  global: "Global",
  tab: "Tabs",
  grid: "Data grid",
  tree: "Sidebar",
  editor: "Query editor",
};

const SCOPE_ORDER: ShortcutScope[] = [
  "global",
  "tab",
  "grid",
  "tree",
  "editor",
];

// Wire the hoisted pureui ShortcutsSection with purequery's real registry, resolve
// and settings mutators + its scope grouping - the same wiring as the settings
// route, so this stays a consume-integration proof over the real action catalog.
function WiredShortcutsSection() {
  const {
    settings,
    addShortcut,
    removeShortcut,
    replaceShortcut,
    resetShortcut,
  } = useSettings();

  const groups = SCOPE_ORDER.map((scope) => ({
    label: SCOPE_LABELS[scope],
    actions: SHORTCUT_ACTIONS.filter((action) => action.scope === scope),
  }));

  return (
    <ShortcutsSection
      actions={SHORTCUT_ACTIONS}
      effective={resolveShortcuts(settings.shortcuts)}
      overrides={settings.shortcuts}
      store={{
        add: addShortcut,
        remove: removeShortcut,
        replace: replaceShortcut,
        reset: resetShortcut,
      }}
      findConflict={findConflict}
      groups={groups}
      help="Press Edit and type a new combination."
    />
  );
}

// `shortcuts` now holds a per-action string[]; seed it through a cast so a
// failure means the section/array model is missing, not a test-file typo.
function renderSection(overrides: Record<string, string[]> = {}) {
  const seeded = {
    ...DEFAULT_SETTINGS,
    shortcuts: overrides,
  } as unknown as Settings;
  const store = createInMemorySettingsStore(seeded);

  return render(
    <HotkeysProvider>
      <SettingsProvider store={store}>
        <WiredShortcutsSection />
      </SettingsProvider>
    </HotkeysProvider>,
  );
}

describe("ShortcutsSection", () => {
  // C-01 - behavior: one row per action.
  it("should render a row for every registry action", async () => {
    renderSection();

    for (const action of SHORTCUT_ACTIONS) {
      expect(await screen.findByText(action.name)).toBeInTheDocument();
    }
  });

  // C-02 - behavior: an overridden row shows the custom binding label as a chip.
  it("should show the override binding label if an override is set", async () => {
    renderSection({ "toggle-sidebar": ["Mod+Shift+H"] });

    expect(
      await screen.findByText(formatForDisplay("Mod+Shift+H")),
    ).toBeInTheDocument();
  });
});
