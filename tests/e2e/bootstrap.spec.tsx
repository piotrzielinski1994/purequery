import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AppProviders } from "@/app/providers";
import { rootRoute } from "@/routes/__root";
import { indexRoute } from "@/routes/index";

function renderApp(initialPath = "/") {
  const routeTree = rootRoute.addChildren([indexRoute]);
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });

  return render(
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>,
  );
}

describe("workspace routing", () => {
  // AC-001 — behavior (first run with no workspacePath shows the Open-workspace prompt, sidebar, and console)
  it("should render the open-workspace prompt at the home route with no workspace open", async () => {
    renderApp("/");
    expect(
      await screen.findByRole("button", { name: /open workspace folder/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("tree", { name: /navigator/i }),
    ).toBeInTheDocument();
  });

  // AC-002 — behavior (the console region is visible in the empty state)
  it("should render the console region before a workspace is open", async () => {
    renderApp("/");
    await screen.findByRole("button", { name: /open workspace folder/i });
    expect(
      screen.getByRole("region", { name: /console/i }),
    ).toBeInTheDocument();
  });

  // behavior (unknown route -> 404)
  it("should render a not-found view for an unknown route", async () => {
    renderApp("/this-route-does-not-exist");
    expect(await screen.findByText(/404/i)).toBeInTheDocument();
    expect(screen.getByText(/does not exist/i)).toBeInTheDocument();
  });
});
