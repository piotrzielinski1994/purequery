import { describe, expect, it } from "vitest";

import {
  SHORTCUT_ACTIONS,
  type ShortcutOverrides,
} from "@/lib/shortcuts/registry";
import { findConflict, resolveShortcuts } from "@/lib/shortcuts/resolve";

describe("resolveShortcuts (array model)", () => {
  // C-01, TC-C1 - behavior: an absent override resolves to a single-element list of the default.
  it("should resolve every action to a single-element list of its default if no overrides are given", () => {
    const effective = resolveShortcuts({});

    SHORTCUT_ACTIONS.forEach((action) => {
      expect(effective[action.id]).toEqual([action.defaultHotkey]);
    });
  });

  // C-07 - behavior: an override for an unknown action id is ignored.
  it("should ignore an override for an unknown action id and keep all defaults", () => {
    const overrides = {
      bogus: ["Mod+Q"],
    } as unknown as ShortcutOverrides;

    const effective = resolveShortcuts(overrides);

    expect(effective).not.toHaveProperty("bogus");
    SHORTCUT_ACTIONS.forEach((action) => {
      expect(effective[action.id]).toEqual([action.defaultHotkey]);
    });
  });
});

describe("findConflict (array model)", () => {
  // C-06, TC-C6 - behavior: same combo, same scope IS a conflict (matches the default binding).
  it("should return toggle-sidebar if toggle-console (global) is rebound to Mod+B owned by toggle-sidebar (global)", () => {
    const effective = resolveShortcuts({});

    const owner = findConflict("Mod+B", "toggle-console", effective);

    expect(owner).toBe("toggle-sidebar");
  });
});
