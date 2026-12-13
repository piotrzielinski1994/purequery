import { describe, expect, it } from "vitest";
import {
  applyTokenCandidate,
  type TokenCandidate,
  tokenCandidates,
  tokenCompletionAt,
} from "@/components/workspace/token-complete";
import type { EnvMap } from "@/lib/workspace/dotenv";

const env: EnvMap = new Map([
  ["PORT", { value: "3000", source: ".env", folderId: null }],
  ["HOST", { value: "localhost", source: ".env", folderId: null }],
  ["TOKEN", { value: "t", source: "billing/.env", folderId: "folder-billing" }],
  ["BASE", { value: "b", source: "billing/.env", folderId: "folder-billing" }],
]);

describe("tokenCandidates", () => {
  it("should list every env key as process.env.KEY tagged dotenv with its source file", () => {
    const byName = Object.fromEntries(
      tokenCandidates(env).map((c) => [c.name, `${c.kind} ${c.source}`]),
    );

    expect(byName["process.env.HOST"]).toBe("dotenv .env");
    expect(byName["process.env.TOKEN"]).toBe("dotenv billing/.env");
  });

  it("should group same-source keys and lead with the nearest folder", () => {
    expect(tokenCandidates(env).map((c) => c.name)).toEqual([
      "process.env.BASE",
      "process.env.TOKEN",
      "process.env.HOST",
      "process.env.PORT",
    ]);
  });
});

describe("tokenCompletionAt", () => {
  const all: TokenCandidate[] = tokenCandidates(env);

  it("should offer all candidates if the caret is right after an open {{", () => {
    const text = "asd/{{";
    const result = tokenCompletionAt(text, text.length, all);

    expect(result?.prefix).toBe("");
    expect(result?.candidates).toHaveLength(4);
  });

  it("should filter candidates by the typed prefix", () => {
    const text = "{{process.env.h";
    const result = tokenCompletionAt(text, text.length, all);

    expect(result?.candidates.map((c) => c.name)).toEqual(["process.env.HOST"]);
  });

  it("should return null if the caret is not inside an open token", () => {
    expect(tokenCompletionAt("asd/path", 8, all)).toBeNull();
  });

  it("should return null if the caret is past a closed token", () => {
    const text = "{{process.env.HOST}}/x";
    expect(tokenCompletionAt(text, text.length, all)).toBeNull();
  });

  it("should return null if no candidate matches the prefix", () => {
    const text = "{{zzz";
    expect(tokenCompletionAt(text, text.length, all)).toBeNull();
  });

  it("should complete a token whose closing braces already follow the caret", () => {
    const text = "{{HO}}";
    const result = tokenCompletionAt(text, 4, all);

    expect(result?.prefix).toBe("HO");
    expect(result?.candidates.map((c) => c.name)).toEqual(["process.env.HOST"]);
  });
});

describe("applyTokenCandidate", () => {
  const all = tokenCandidates(env);

  it("should insert the name and auto-close with braces", () => {
    const text = "asd/{{HO";
    const completion = tokenCompletionAt(text, text.length, all);
    if (!completion) {
      throw new Error("no completion");
    }

    const result = applyTokenCandidate(
      text,
      completion,
      text.length,
      completion.candidates[0],
    );

    expect(result.text).toBe("asd/{{process.env.HOST}}");
    expect(result.caret).toBe(result.text.length);
  });

  it("should not double the closing braces if they already follow", () => {
    const text = "{{HO}}/x";
    const completion = tokenCompletionAt(text, 4, all);
    if (!completion) {
      throw new Error("no completion");
    }

    const result = applyTokenCandidate(
      text,
      completion,
      4,
      completion.candidates[0],
    );

    expect(result.text).toBe("{{process.env.HOST}}/x");
    expect(result.caret).toBe("{{process.env.HOST}}".length);
  });
});
