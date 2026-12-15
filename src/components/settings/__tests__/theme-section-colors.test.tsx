import { EditorView } from "@codemirror/view";
import { applyDefaults, DEFAULT_THEME_COLORS } from "@pziel/pureui";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { ThemeSection } from "@/components/settings/theme-section";
import {
  useWorkspace,
  WorkspaceProvider,
} from "@/components/workspace/workspace-context";
import { createInMemorySettingsStore } from "@/lib/settings/in-memory-store";
import {
  DEFAULT_SETTINGS,
  type Settings,
  type ThemeColors,
} from "@/lib/settings/settings";
import { SettingsProvider } from "@/lib/settings/settings-context";
import { ThemeProvider } from "@/lib/theme/theme-context";
import { QueryWrapper } from "@/test/query-wrapper";

// The ThemeSection renders a raw-JSON color editor seeded with the FULL effective
// color set (every app + editor token, both modes). Editing it to a new primary
// and saving persists ONLY the sparse diff via saveThemeColors; a token edited
// back to its default drops out; invalid JSON blocks the save.
//
// We assert persistence through a recording store.save (the observable contract:
// what lands in settings.theme.colors). The editor registers with the workspace
// active-editor seam, so the save is driven through saveActive (the Mod+S path);
// invalid JSON turns popupCanSave off.

// jsdom has no matchMedia; the ThemeProvider subscribes to it.
function stubMatchMedia(matches = false) {
  window.matchMedia = ((query: string) => {
    void query;
    return {
      matches,
      media: "(prefers-color-scheme: dark)",
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => true,
    };
  }) as unknown as typeof window.matchMedia;
}

function EditorHarness() {
  const { saveActive, popupCanSave } = useWorkspace();
  return (
    <div>
      <button type="button" onClick={saveActive}>
        fire shortcut
      </button>
      <span data-testid="popup-can-save">{String(popupCanSave)}</span>
    </div>
  );
}

// Dispatch inside act so the onChange -> setText flushes BEFORE the save fires.
async function setDoc(text: string) {
  const view = EditorView.findFromDOM(
    document.querySelector<HTMLElement>(".cm-editor")!,
  )!;
  await act(async () => {
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: text },
    });
  });
}

function renderSection(initial?: ThemeColors) {
  stubMatchMedia(false);
  const seeded: Settings = {
    ...DEFAULT_SETTINGS,
    theme: { mode: "light", colors: initial ?? DEFAULT_SETTINGS.theme.colors },
  };
  const inner = createInMemorySettingsStore(seeded);
  const saved: Settings[] = [];
  const store = {
    load: inner.load,
    save: (s: Settings) => {
      saved.push(s);
      return inner.save(s);
    },
  };
  render(
    <QueryWrapper>
      <SettingsProvider store={store}>
        <ThemeProvider>
          <WorkspaceProvider>
            <EditorHarness />
            <ThemeSection />
          </WorkspaceProvider>
        </ThemeProvider>
      </SettingsProvider>
    </QueryWrapper>,
  );
  return { saved };
}

afterEach(() => {
  document.documentElement.classList.remove("dark");
  document.documentElement.removeAttribute("style");
  // @ts-expect-error - drop the stub between tests.
  delete window.matchMedia;
});

describe("ThemeSection color editor", () => {
  // AC-005, AC-006, TC-006 - side-effect-contract: editing a token to a new value
  // then saving persists ONLY the diff (sparse) to theme.colors.
  it("should persist the sparse diff if a token is edited and saved", async () => {
    const user = userEvent.setup();
    const { saved } = renderSection();

    await waitFor(() => {
      expect(document.querySelector(".cm-editor")).not.toBeNull();
    });

    const full = applyDefaults(
      DEFAULT_SETTINGS.theme.colors,
      DEFAULT_THEME_COLORS,
    );
    const edited: ThemeColors = {
      ...full,
      light: {
        ...full.light,
        tokens: { ...full.light.tokens, primary: "oklch(0.55 0.22 27)" },
      },
    };
    await setDoc(JSON.stringify(edited, null, 2));
    await user.click(screen.getByRole("button", { name: /fire shortcut/i }));

    await waitFor(() => {
      expect(saved.length).toBeGreaterThan(0);
    });
    const persisted = saved.at(-1)!.theme.colors;
    // ONLY the diff is stored - the primary override, nothing else.
    expect(persisted.light.tokens.primary).toBe("oklch(0.55 0.22 27)");
    expect(persisted.light.tokens.background).toBeUndefined();
  });

  // AC-012, TC-012 - side-effect-contract: malformed JSON blocks the save (no
  // persist) - the Save affordance is disabled.
  it("should block saving if the color JSON is malformed", async () => {
    const { saved } = renderSection();

    await waitFor(() => {
      expect(document.querySelector(".cm-editor")).not.toBeNull();
    });

    await setDoc("{ not json");

    await waitFor(() => {
      expect(screen.getByTestId("popup-can-save")).toHaveTextContent("false");
    });
    expect(saved.length).toBe(0);
  });

  // AC-012 - side-effect-contract: a structurally-wrong shape (missing the
  // {light,dark} sections) also blocks the save.
  it("should block saving if the color JSON is the wrong shape", async () => {
    renderSection();

    await waitFor(() => {
      expect(document.querySelector(".cm-editor")).not.toBeNull();
    });

    await setDoc(JSON.stringify({ light: { tokens: {} } }));

    await waitFor(() => {
      expect(screen.getByTestId("popup-can-save")).toHaveTextContent("false");
    });
  });

  // AC-012, TC-015 - side-effect-contract: a non-string token value blocks the
  // save and nothing is persisted.
  it("should block saving if a token value is not a string", async () => {
    const user = userEvent.setup();
    const { saved } = renderSection();

    await waitFor(() => {
      expect(screen.getByTestId("popup-can-save")).toHaveTextContent("true");
    });

    await setDoc(
      JSON.stringify({
        light: { tokens: { primary: 42 }, editor: {} },
        dark: { tokens: {}, editor: {} },
      }),
    );
    await user.click(screen.getByRole("button", { name: /fire shortcut/i }));

    await waitFor(() => {
      expect(screen.getByTestId("popup-can-save")).toHaveTextContent("false");
    });
    expect(saved.length).toBe(0);
  });
});
