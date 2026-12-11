import { describe, expect, it } from "vitest";
import {
  closeAllTabs,
  closeTab,
  MAIN_PANE_ID,
  mergePanes,
  openTab,
  type PanesState,
  paneIds,
  paneInDirection,
  removePane,
  removeTabEverywhere,
  setSplitRatio,
  singlePane,
  splitPane,
} from "@/lib/workspace/panes";

const split = (
  state: PanesState,
  paneId: string,
  orientation: "horizontal" | "vertical",
  id: string,
) => splitPane(state, paneId, orientation, { paneId: id, splitId: `s-${id}` });

// main | right, with right split into right (top) / bottom.
const grid = () => {
  const base = singlePane(["a", "b"], "b");
  return split(
    split(base, MAIN_PANE_ID, "horizontal", "right"),
    "right",
    "vertical",
    "bottom",
  );
};

describe("panes", () => {
  it("should move the active tab to a split pane opened after the source and focus it", () => {
    const state = split(
      singlePane(["a", "b"], "b"),
      MAIN_PANE_ID,
      "horizontal",
      "right",
    );
    expect(paneIds(state.layout)).toEqual([MAIN_PANE_ID, "right"]);
    expect(state.panes.right).toMatchObject({
      tabIds: ["b"],
      activeTabId: "b",
    });
    expect(state.panes[MAIN_PANE_ID]).toMatchObject({
      tabIds: ["a"],
      activeTabId: "a",
    });
    expect(state.focusedPaneId).toBe("right");
  });

  it("should keep the only tab in the source pane when splitting", () => {
    const state = split(
      singlePane(["a"], "a"),
      MAIN_PANE_ID,
      "vertical",
      "down",
    );
    expect(state.panes[MAIN_PANE_ID].tabIds).toEqual(["a"]);
    expect(state.panes.down.tabIds).toEqual(["a"]);
  });

  it("should open a tab only in the given pane", () => {
    const state = openTab(grid(), "bottom", "c");
    expect(state.panes.bottom).toMatchObject({
      tabIds: ["b", "c"],
      activeTabId: "c",
    });
    expect(state.panes[MAIN_PANE_ID].tabIds).toEqual(["a"]);
  });

  it("should remove a pane when its last tab closes and hand focus to the nearest pane", () => {
    const state = closeTab(grid(), "bottom", "b");
    expect(paneIds(state.layout)).toEqual([MAIN_PANE_ID, "right"]);
    expect(state.panes.bottom).toBeUndefined();
    expect(state.focusedPaneId).toBe("right");
  });

  it("should keep the only pane and clear its tabs on close all", () => {
    const state = closeAllTabs(singlePane(["a"], "a"), MAIN_PANE_ID);
    expect(paneIds(state.layout)).toEqual([MAIN_PANE_ID]);
    expect(state.panes[MAIN_PANE_ID]).toMatchObject({
      tabIds: [],
      activeTabId: null,
    });
  });

  it("should close a removed node's tab in every pane", () => {
    const state = removeTabEverywhere(openTab(grid(), "bottom", "a"), "b");
    expect(state.panes[MAIN_PANE_ID].tabIds).toEqual(["a"]);
    expect(state.panes.right).toBeUndefined();
    expect(state.panes.bottom).toMatchObject({
      tabIds: ["a"],
      activeTabId: "a",
    });
  });

  it("should collapse the parent split when a pane is removed", () => {
    const state = removePane(grid(), MAIN_PANE_ID);
    expect(state.layout).toMatchObject({
      kind: "split",
      orientation: "vertical",
    });
    expect(paneIds(state.layout)).toEqual(["right", "bottom"]);
  });

  it("should find the neighbour pane in each direction", () => {
    const state = grid();
    expect(paneInDirection(state, MAIN_PANE_ID, "right")).toBe("right");
    expect(paneInDirection(state, "bottom", "left")).toBe(MAIN_PANE_ID);
    expect(paneInDirection(state, "right", "down")).toBe("bottom");
    expect(paneInDirection(state, "bottom", "up")).toBe("right");
    expect(paneInDirection(state, MAIN_PANE_ID, "left")).toBeNull();
  });

  it("should prefer the neighbour sharing the most edge after a ratio change", () => {
    const state = setSplitRatio(grid(), "s-bottom", 0.8);
    expect(paneInDirection(state, MAIN_PANE_ID, "right")).toBe("right");
  });

  it("should round-trip a persisted layout and reject a malformed one", () => {
    const state = grid();
    expect(mergePanes(JSON.parse(JSON.stringify(state)))).toEqual(state);
    expect(mergePanes({ panes: {}, layout: { kind: "split" } })).toBeNull();
    const duplicated = {
      ...state,
      layout: {
        ...state.layout,
        second: { kind: "pane", paneId: MAIN_PANE_ID },
      },
    };
    expect(mergePanes(duplicated)).toBeNull();
  });
});
