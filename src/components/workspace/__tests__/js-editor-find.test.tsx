import { fireEvent, render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { JsEditor } from "@/components/workspace/js-editor";
import { clearLogLines, linesMatching } from "@/test/log-capture";

vi.mock("@/lib/logging/log", async () =>
  (await import("@/test/log-capture")).createLogModuleMock(),
);

beforeEach(() => {
  clearLogLines();
});

describe("JsEditor find (R1)", () => {
  // AC-016, AC-020, TC-025 - behavior: the open-find key shows the shared pureui find panel (never
  // CodeMirror's default) and writes one `sql: find open` line
  it("should open the pureui find panel and log sql: find open once if the find key is pressed in the editor", async () => {
    const { container } = render(
      <JsEditor
        value="db.query('select 1')"
        onChange={() => {}}
        engine="postgres"
        schema={[]}
      />,
    );
    const content = container.querySelector<HTMLElement>(".cm-content");
    if (!content) {
      throw new Error(".cm-content not found");
    }

    fireEvent.keyDown(content, { key: "f", code: "KeyF", ctrlKey: true });

    await waitFor(() => {
      expect(linesMatching(/^sql: find open\b/, "info")).toHaveLength(1);
    });
    expect(container.querySelector(".cm-search")).toBeNull();
    expect(container.querySelector(".cm-pureui-find")).not.toBeNull();
  });
});
