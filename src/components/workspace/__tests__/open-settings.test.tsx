import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { fixtureTree } from "@/components/workspace/__tests__/fixtures";
import { WorkspaceProvider } from "@/components/workspace/workspace-context";
import { WorkspaceLayout } from "@/components/workspace/workspace-layout";
import { QueryWrapper } from "@/test/query-wrapper";

function renderAtWorkspace() {
  const rootRoute = createRootRoute({ component: Outlet });
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    component: () => (
      <WorkspaceProvider tree={fixtureTree} initialActiveTabId="db-admin">
        <WorkspaceLayout />
      </WorkspaceProvider>
    ),
  });
  const settingsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/settings",
    component: () => <h1>Settings page</h1>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute, settingsRoute]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  render(
    <QueryWrapper>
      <RouterProvider router={router} />
    </QueryWrapper>,
  );
}

describe("open settings", () => {
  it("should show the settings page if the palette command is picked", async () => {
    const user = userEvent.setup();
    renderAtWorkspace();
    await screen.findAllByRole("treeitem");

    fireEvent.keyDown(window, { key: "k", metaKey: true });
    await user.click(screen.getByText("Open settings"));

    expect(await screen.findByText("Settings page")).toBeInTheDocument();
  });

  it("should show the settings page if Mod+, is pressed", async () => {
    renderAtWorkspace();
    await screen.findAllByRole("treeitem");

    fireEvent.keyDown(window, { key: ",", ctrlKey: true });

    expect(await screen.findByText("Settings page")).toBeInTheDocument();
  });
});
