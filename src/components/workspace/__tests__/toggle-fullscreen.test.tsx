import type { WindowController } from "@pziel/pureui";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fixtureTree } from "@/components/workspace/__tests__/fixtures";
import { WorkspaceProvider } from "@/components/workspace/workspace-context";
import { WorkspaceLayout } from "@/components/workspace/workspace-layout";
import { createInMemorySettingsStore } from "@/lib/settings/in-memory-store";
import { DEFAULT_SETTINGS } from "@/lib/settings/settings";
import { SettingsProvider } from "@/lib/settings/settings-context";
import { ThemeProvider } from "@/lib/theme/theme-context";
import { WindowControllerProvider } from "@/lib/window/window-controller-context";
import { QueryWrapper } from "@/test/query-wrapper";

function stubMatchMedia() {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => true,
  })) as unknown as typeof window.matchMedia;
}

function createFakeController(fullscreen: boolean) {
  return {
    isFullscreen: vi.fn(() => Promise.resolve(fullscreen)),
    setFullscreen: vi.fn(() => Promise.resolve()),
    onFullscreenChange: vi.fn(() => Promise.resolve(() => {})),
  } satisfies WindowController;
}

function renderLayout(controller: WindowController) {
  stubMatchMedia();
  return render(
    <QueryWrapper>
      <SettingsProvider store={createInMemorySettingsStore(DEFAULT_SETTINGS)}>
        <WindowControllerProvider controller={controller}>
          <ThemeProvider>
            <WorkspaceProvider tree={fixtureTree} initialActiveTabId="db-app">
              <WorkspaceLayout />
            </WorkspaceProvider>
          </ThemeProvider>
        </WindowControllerProvider>
      </SettingsProvider>
    </QueryWrapper>,
  );
}

afterEach(() => {
  // @ts-expect-error - drop the stub between tests.
  delete window.matchMedia;
});

describe("toggle-fullscreen shortcut", () => {
  // behavior: F11 on a windowed app enters fullscreen
  it("should enter fullscreen if F11 fires while windowed", async () => {
    const controller = createFakeController(false);
    renderLayout(controller);
    await screen.findByRole("region", { name: /console/i });

    fireEvent.keyDown(window, { key: "F11" });

    await waitFor(() => {
      expect(controller.setFullscreen).toHaveBeenCalledWith(true);
    });
  });

  // behavior: F11 on a fullscreen app leaves fullscreen
  it("should leave fullscreen if F11 fires while fullscreen", async () => {
    const controller = createFakeController(true);
    renderLayout(controller);
    await screen.findByRole("region", { name: /console/i });

    fireEvent.keyDown(window, { key: "F11" });

    await waitFor(() => {
      expect(controller.setFullscreen).toHaveBeenCalledWith(false);
    });
  });
});

describe("toggle-fullscreen command palette entry", () => {
  // behavior: the palette command toggles fullscreen
  it("should enter fullscreen if the Toggle fullscreen command is selected", async () => {
    const user = userEvent.setup();
    const controller = createFakeController(false);
    renderLayout(controller);
    await screen.findByRole("region", { name: /console/i });

    fireEvent.keyDown(window, { key: "k", metaKey: true });
    await user.click(await screen.findByText(/toggle fullscreen/i));

    await waitFor(() => {
      expect(controller.setFullscreen).toHaveBeenCalledWith(true);
    });
  });
});
