import { describe, expect, it, vi } from "vitest";
import { linesMatching } from "@/test/log-capture";

// TC-024 (AC-021): importing the boot module writes `app: frontend boot` once, before React mounts.
// React's root and the router are mocked so the import only boots (nothing renders in jsdom).
const { renderSpy, bootLinesAtRender } = vi.hoisted(() => ({
  renderSpy: vi.fn(),
  bootLinesAtRender: [] as number[],
}));

vi.mock("@/lib/logging/log", async () =>
  (await import("@/test/log-capture")).createLogModuleMock(),
);

vi.mock("react-dom/client", async () => {
  const { linesMatching: matching } = await import("@/test/log-capture");
  const client = {
    createRoot: vi.fn(() => ({
      render: (...args: unknown[]) => {
        bootLinesAtRender.push(matching(/^app: frontend boot$/).length);
        renderSpy(...args);
      },
      unmount: vi.fn(),
    })),
  };
  return { ...client, default: client };
});

vi.mock("@/router", () => ({ router: {} }));

describe("frontend boot", () => {
  // AC-021, TC-024 - behavior: one `app: frontend boot` info line, written before React mounts.
  it("should write app: frontend boot once before React mounts if the boot module runs", async () => {
    document.body.innerHTML = '<div id="root"></div>';

    await import("@/main");

    expect(renderSpy).toHaveBeenCalledTimes(1);
    expect(linesMatching(/^app: frontend boot$/, "info")).toHaveLength(1);
    expect(bootLinesAtRender).toEqual([1]);
  });
});
