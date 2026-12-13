import { describe, expect, it } from "vitest";
import { deserialize, MANIFEST } from "@/lib/workspace/disk-format";
import { effectiveEnv } from "@/lib/workspace/dotenv";
import { describeMissing, substituteTokens } from "@/lib/workspace/variables";

function envOf(rootText: string) {
  const result = deserialize({
    [MANIFEST]: JSON.stringify({ schemaVersion: 1, name: "W" }),
    "x.db.json": JSON.stringify({
      id: "db-x",
      name: "x",
      order: 0,
      engine: "postgres",
      host: "h",
      port: 5432,
      database: "d",
      user: "u",
      password: "p",
    }),
  });
  if (!result.ok) {
    throw new Error(result.error);
  }
  return effectiveEnv(result.tree, rootText, "db-x");
}

describe("substituteTokens single pass (AC-007)", () => {
  // AC-007, TC-016 (edge) - behavior
  it("should splice inserted values literally if a variable value holds an env token and a .env value holds a variable token", () => {
    const result = substituteTokens(
      "{{n}} {{process.env.T}}",
      [{ name: "n", value: "{{process.env.T}}" }],
      envOf("T={{n}}"),
    );

    expect(result).toEqual({ ok: true, sql: "{{process.env.T}} {{n}}" });
  });
});

describe("describeMissing (AC-008)", () => {
  // AC-008, TC-018 - behavior
  it.each([
    [["a"], ["K"], "Undefined variable(s): a; Undefined .env key(s): K"],
    [[], ["K", "L"], "Undefined .env key(s): K, L"],
    [["a", "b"], [], "Undefined variable(s): a, b"],
  ])(
    "should join only the non-empty parts if variables %j and .env keys %j are missing",
    (missingVars, missingEnv, text) => {
      expect(describeMissing(missingVars, missingEnv)).toBe(text);
    },
  );
});
