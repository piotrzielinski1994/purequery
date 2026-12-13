import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fixtureTree } from "@/components/workspace/__tests__/fixtures";
import { SettingsTab } from "@/components/workspace/settings-tab";
import { __resetInFlightConnects } from "@/components/workspace/use-connection";
import { WorkspaceProvider } from "@/components/workspace/workspace-context";

vi.mock("@/lib/tauri", () => ({
  connectDatabase: vi.fn(),
  fetchSchema: vi.fn(() => Promise.resolve([])),
  disconnectDatabase: vi.fn(),
  cancelConnect: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

beforeAll(() => {
  if (!Element.prototype.hasPointerCapture) {
    Element.prototype.hasPointerCapture = () => false;
  }
  if (!Element.prototype.setPointerCapture) {
    Element.prototype.setPointerCapture = () => {};
  }
  if (!Element.prototype.releasePointerCapture) {
    Element.prototype.releasePointerCapture = () => {};
  }
});

beforeEach(() => {
  vi.clearAllMocks();
  __resetInFlightConnects();
});

function renderSettings(activeTabId: string) {
  return render(
    <WorkspaceProvider tree={fixtureTree} initialActiveTabId={activeTabId}>
      <SettingsTab />
    </WorkspaceProvider>,
  );
}

async function pickEngine(
  user: ReturnType<typeof userEvent.setup>,
  name: string,
) {
  await user.click(screen.getByRole("combobox", { name: /type/i }));
  await user.click(await screen.findByRole("option", { name }));
}

const portInput = () => screen.getByRole("textbox", { name: /port/i });

describe("Port input with an env token (AC-005)", () => {
  // AC-005, TC-012 (edge) - behavior
  it("should keep a token port text with Connect enabled across an engine switch if a default numeric port is still replaced", async () => {
    const user = userEvent.setup();
    renderSettings("db-app");

    await pickEngine(user, "MySQL");
    expect(portInput()).toHaveValue("3306");

    await user.click(portInput());
    await user.clear(portInput());
    await user.paste("{{process.env.PORT}}");

    expect(portInput()).toHaveValue("{{process.env.PORT}}");
    expect(screen.getByRole("button", { name: /^connect$/i })).toBeEnabled();

    await pickEngine(user, "Postgres");

    expect(portInput()).toHaveValue("{{process.env.PORT}}");
  });
});
