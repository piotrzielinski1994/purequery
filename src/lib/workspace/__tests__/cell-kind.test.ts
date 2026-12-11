import { describe, expect, it } from "vitest";
import { cellKindOf } from "@/lib/workspace/cell-kind";

describe("cellKindOf", () => {
  it.each([
    ["varchar", "text"],
    ["character varying(255)", "text"],
    ["TEXT", "text"],
    ["NVarchar", "text"],
    ["BigVarChar", "text"],
    ["bpchar", "text"],
    ["string", "text"],
    ["int4", "number"],
    ["BIGINT", "number"],
    ["Intn", "number"],
    ["numeric(10,2)", "number"],
    ["float8", "number"],
    ["double", "number"],
    ["Decimaln", "number"],
    ["long", "number"],
    ["number", "number"],
    ["bool", "boolean"],
    ["BOOLEAN", "boolean"],
    ["Bitn", "boolean"],
    ["timestamptz", "temporal"],
    ["date", "temporal"],
    ["Datetime2", "temporal"],
    ["interval", "temporal"],
    ["uuid", "other"],
    ["jsonb", "other"],
    ["_int4", "other"],
    ["integer[]", "other"],
    ["inet", "other"],
    ["point", "other"],
    ["", "other"],
  ])("should classify %s as %s", (dataType, kind) => {
    expect(cellKindOf(dataType)).toBe(kind);
  });

  it("should classify a missing type as other", () => {
    expect(cellKindOf(undefined)).toBe("other");
    expect(cellKindOf(null)).toBe("other");
  });
});
