import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fixtureConsoleLines,
  fixtureTree,
} from "@/components/workspace/__tests__/fixtures";
import { Console } from "@/components/workspace/console";
import {
  useLogLines,
  WorkspaceProvider,
} from "@/components/workspace/workspace-context";

const SEED: ReadonlyArray<{ raw: string; level: number }> = [
  {
    raw: "[2026-07-10T12:34:56Z][INFO] connect connection_id=db1 engine=postgres tables=12 (34ms)",
    level: 3,
  },
  {
    raw: "[2026-07-10T12:34:56Z][ERROR] connect connection_id=db1 engine=mysql failed (40ms): connection refused",
    level: 5,
  },
  {
    raw: "[2026-07-10T12:34:56Z][INFO] disconnect connection_id=db1",
    level: 3,
  },
];

function Harness() {
  const { appendLogLine, logLines } = useLogLines();
  return (
    <div>
      <button
        type="button"
        onClick={() => {
          for (const line of SEED) {
            appendLogLine(line.raw, line.level);
          }
        }}
      >
        seed logs
      </button>
      <button
        type="button"
        onClick={() =>
          appendLogLine(
            `[2026-07-10T12:35:00Z][INFO] query kind=sql connection_id=db1 seq=${logLines.length}`,
            3,
          )
        }
      >
        append log
      </button>
      <Console />
    </div>
  );
}

function renderConsole() {
  return render(
    <WorkspaceProvider tree={fixtureTree} consoleLines={fixtureConsoleLines}>
      <Harness />
    </WorkspaceProvider>,
  );
}

function consoleRegion(): HTMLElement {
  return screen.getByRole("region", { name: /console/i });
}

function logItemTexts(): string[] {
  return within(consoleRegion())
    .queryAllByRole("listitem")
    .map((li) => li.textContent ?? "");
}

// Places every scroll container between the log list and the Console region at `scrollTop` of a
// 1000px-high content in a 200px viewport, then fires the user's scroll on each.
function scrollLogsTo(scrollTop: number) {
  const list = screen.getByRole("list", { name: "Application logs" });
  const region = consoleRegion();
  for (
    let el: HTMLElement | null = list.parentElement;
    el && el !== region;
    el = el.parentElement
  ) {
    Object.defineProperty(el, "scrollHeight", {
      configurable: true,
      value: 1000,
    });
    Object.defineProperty(el, "clientHeight", {
      configurable: true,
      value: 200,
    });
    Object.defineProperty(el, "scrollTop", {
      configurable: true,
      writable: true,
      value: scrollTop,
    });
    el.dispatchEvent(new Event("scroll"));
  }
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Console Logs tab on the shared LogsPanel (F2)", () => {
  // AC-015, TC-021 - behavior (pin): the Logs query and its filter survive a History round trip
  it("should keep the Logs query and filter if the user switches to History and back", async () => {
    const user = userEvent.setup();
    renderConsole();
    await user.click(screen.getByRole("button", { name: "seed logs" }));
    await user.click(screen.getByRole("tab", { name: /logs/i }));

    await user.type(
      within(consoleRegion()).getByRole("searchbox", { name: "Search logs" }),
      "engine:postgres",
    );
    await user.click(screen.getByRole("tab", { name: /history/i }));
    await user.click(screen.getByRole("tab", { name: /logs/i }));

    expect(
      within(consoleRegion()).getByRole("searchbox", { name: "Search logs" }),
    ).toHaveValue("engine:postgres");
    const texts = logItemTexts();
    expect(texts).toHaveLength(1);
    expect(texts[0]).toContain("engine=postgres");
    expect(screen.getByRole("tab", { name: /logs/i }).textContent).toContain(
      "(3)",
    );
  });

  // AC-015 (UI States "Scrolled up") - behavior: a new line does not pull a scrolled-up list down,
  // and following resumes once the user is back at the bottom
  it("should not scroll to a new log line if the user scrolled the Logs list up, and follow again at the bottom", async () => {
    const user = userEvent.setup();
    renderConsole();
    await user.click(screen.getByRole("button", { name: "seed logs" }));
    await user.click(screen.getByRole("tab", { name: /logs/i }));
    const scrollIntoView = vi.spyOn(Element.prototype, "scrollIntoView");

    scrollLogsTo(100);
    scrollIntoView.mockClear();
    await user.click(screen.getByRole("button", { name: "append log" }));

    expect(logItemTexts()).toHaveLength(SEED.length + 1);
    expect(scrollIntoView).not.toHaveBeenCalled();

    scrollLogsTo(795);
    await user.click(screen.getByRole("button", { name: "append log" }));

    expect(logItemTexts()).toHaveLength(SEED.length + 2);
    expect(scrollIntoView).toHaveBeenCalled();
  });
});
