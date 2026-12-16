import { describe, expect, it } from "vitest";
import { actionTargetId } from "@/lib/workspace/action-target";

describe("actionTargetId", () => {
  it("should target the one selected node over the active tab", () => {
    expect(actionTargetId(new Set(["db-a"]), "db-b")).toBe("db-a");
  });

  it("should target the active tab when nothing is selected", () => {
    expect(actionTargetId(new Set(), "db-b")).toBe("db-b");
  });

  it("should have no target for a multi-selection", () => {
    expect(actionTargetId(new Set(["db-a", "db-c"]), "db-b")).toBeNull();
  });
});
