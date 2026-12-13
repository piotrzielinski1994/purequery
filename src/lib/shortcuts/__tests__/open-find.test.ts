import { describe, expect, it } from "vitest";

import { SHORTCUT_ACTIONS } from "@/lib/shortcuts/registry";

describe("open-find shortcut action", () => {
  // behavior: the action is registered so it appears in the keymap editor (AC-003, TC-003)
  it("should be registered in the shortcut registry", () => {
    const action = SHORTCUT_ACTIONS.find((a) => a.id === "open-find");
    expect(action).toBeDefined();
  });
});
