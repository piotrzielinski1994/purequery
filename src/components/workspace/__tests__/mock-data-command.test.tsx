import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fixtureTree } from "@/components/workspace/__tests__/fixtures";
import { WorkspaceProvider } from "@/components/workspace/workspace-context";
import { WorkspaceLayout } from "@/components/workspace/workspace-layout";
import { QueryWrapper } from "@/test/query-wrapper";

const COMMAND = "Generate mock data";

function openPalette() {
  fireEvent.keyDown(window, { key: "k", metaKey: true });
}

describe("Generate mock data palette command (AC-001)", () => {
  // AC-001, TC-001 - behavior: the command is offered while a table tab is active.
  it("should offer the Generate mock data command when a table tab is active", () => {
    render(
      <QueryWrapper>
        <WorkspaceProvider tree={fixtureTree} initialActiveTabId="tbl-accounts">
          <WorkspaceLayout />
        </WorkspaceProvider>
      </QueryWrapper>,
    );

    openPalette();

    expect(screen.getByText(COMMAND)).toBeInTheDocument();
  });

  // AC-001 - behavior: the command is hidden when a database (non-table) tab is active.
  it("should not offer the Generate mock data command when a database tab is active", () => {
    render(
      <QueryWrapper>
        <WorkspaceProvider tree={fixtureTree} initialActiveTabId="db-admin">
          <WorkspaceLayout />
        </WorkspaceProvider>
      </QueryWrapper>,
    );

    openPalette();

    expect(screen.queryByText(COMMAND)).not.toBeInTheDocument();
  });
});
