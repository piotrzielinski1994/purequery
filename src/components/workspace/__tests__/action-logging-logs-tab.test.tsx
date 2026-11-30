import { invoke } from "@tauri-apps/api/core";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fixtureConsoleLines,
  fixtureTree,
} from "@/components/workspace/__tests__/fixtures";
import { Console } from "@/components/workspace/console";
import { WorkspaceProvider } from "@/components/workspace/workspace-context";
import { log } from "@/lib/logging/log";
import type { LogStream } from "@/lib/logging/log-stream";

// TC-009 (AC-008): a line written through the REAL facade in a Tauri host reaches the Logs tab (via
// the log stream the Rust Webview target feeds) and never the Console tab. The native boundary is
// faked end to end: `invoke("log_message")` echoes the line back through the injected LogStream the
// way tauri-plugin-log's Webview target does.
vi.mock("@tauri-apps/api/core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tauri-apps/api/core")>()),
  invoke: vi.fn(),
}));

type HostWindow = Window & { __TAURI_INTERNALS__?: unknown };

function createEchoStream() {
  let listener: ((raw: string, level: number) => void) | null = null;
  const stream: LogStream = {
    subscribe: (onLine) => {
      listener = onLine;
      return Promise.resolve(() => {
        listener = null;
      });
    },
  };
  vi.mocked(invoke).mockImplementation((command, args) => {
    if (command === "log_message") {
      const { message } = args as { level: string; message: string };
      listener?.(`[2026-11-30T12:00:00Z][INFO] ${message}`, 3);
    }
    return Promise.resolve(undefined);
  });
  return stream;
}

afterEach(() => {
  delete (window as HostWindow).__TAURI_INTERNALS__;
  vi.mocked(invoke).mockReset();
});

function consoleRegion(): HTMLElement {
  return screen.getByRole("region", { name: /console/i });
}

describe("facade lines in the Console panel", () => {
  // AC-008, TC-009 - behavior: the facade line is listed on the Logs tab and absent from the
  // Console tab, whose lines stay the seeded ones.
  it("should list a facade line in the Logs tab and not in the Console tab if the app logs through the facade", async () => {
    const user = userEvent.setup();
    (window as HostWindow).__TAURI_INTERNALS__ = {};
    const stream = createEchoStream();
    render(
      <WorkspaceProvider
        tree={fixtureTree}
        consoleLines={fixtureConsoleLines}
        logStream={stream}
      >
        <Console />
      </WorkspaceProvider>,
    );
    await act(async () => {
      await Promise.resolve();
    });

    act(() => {
      log.info("tree: rename node_id=n1");
    });

    await user.click(screen.getByRole("tab", { name: /logs/i }));
    const logTexts = within(consoleRegion())
      .queryAllByRole("listitem")
      .map((li) => li.textContent ?? "");
    expect(
      logTexts.some((text) => text.includes("tree: rename node_id=n1")),
    ).toBe(true);

    await user.click(screen.getByRole("tab", { name: /^console/i }));
    expect(consoleRegion()).not.toHaveTextContent("tree: rename node_id=n1");
    for (const line of fixtureConsoleLines) {
      expect(consoleRegion()).toHaveTextContent(line);
    }
  });
});
