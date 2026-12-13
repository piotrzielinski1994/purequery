import { describe, expect, it } from "vitest";
import type { DatabaseObject, ObjectKind } from "@/lib/workspace/model";
// Pure per-engine availability table for the database object tabs (F14). Does not exist yet - the
// import fails until object-tabs.ts ships, so each test fails on the missing symbol, not a typo.
// objectTabsFor(engine) -> the ordered {kind,label}[] of object tabs an engine supports.
import { objectListLabel, objectTabsFor } from "@/lib/workspace/object-tabs";

function kindsOf(engine: Parameters<typeof objectTabsFor>[0]): ObjectKind[] {
  return objectTabsFor(engine).map((tab) => tab.kind);
}

describe("objectTabsFor (AC-001..004, TC-001..004)", () => {
  // AC-001, TC-001 - behavior (Postgres supports all four kinds, in card order)
  it("should return procedure, function, trigger and sequence tabs for postgres", () => {
    expect(kindsOf("postgres")).toEqual([
      "procedure",
      "function",
      "trigger",
      "sequence",
    ]);
  });
});

describe("objectListLabel (spec edge case #4 - schema disambiguation)", () => {
  const obj = (schema: string | null, name: string): DatabaseObject => ({
    schema,
    name,
    definition: "",
  });

  it("should show the bare name if all objects share one schema", () => {
    const objects = [obj("public", "audit"), obj("public", "purge")];
    expect(objectListLabel(objects, objects[0])).toBe("audit");
  });

  it("should qualify with schema.name if the set spans more than one schema", () => {
    const objects = [obj("public", "audit"), obj("app", "audit")];
    expect(objectListLabel(objects, objects[0])).toBe("public.audit");
    expect(objectListLabel(objects, objects[1])).toBe("app.audit");
  });

  it("should show the bare name for a null-schema object even in a multi-schema set", () => {
    const objects = [obj("public", "audit"), obj(null, "audit")];
    expect(objectListLabel(objects, objects[1])).toBe("audit");
  });
});
