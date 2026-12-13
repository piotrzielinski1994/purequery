/// <reference types="node" />
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { DEFAULT_THEME_COLORS } from "@/lib/theme/theme-defaults";

// theme-defaults.ts is the single source of truth for the built-in (non-sparse)
// color values. App-token light values mirror the canonical `:root`, dark mirror
// `.dark`. Those tokens live in @pziel/pureui/styles/theme.css (imported by
// src/index.css); read it off disk to cross-check.
const nodeRequire = createRequire(import.meta.url);
const indexCss = readFileSync(
  nodeRequire.resolve("@pziel/pureui/styles/theme.css"),
  "utf8",
);

// Pull a `--token: value;` declaration out of the `:root {...}` or `.dark {...}`
// block in index.css, whitespace-normalized.
function cssVar(block: ":root" | ".dark", token: string): string {
  const start = indexCss.indexOf(`${block} {`);
  expect(start).toBeGreaterThanOrEqual(0);
  const body = indexCss.slice(start).split("}")[0];
  const match = body.match(new RegExp(`--${token}:\\s*([^;]+);`));
  expect(match).not.toBeNull();
  return (match![1] ?? "").trim();
}

const norm = (value: string): string => value.replace(/\s+/g, " ").trim();

describe("DEFAULT_THEME_COLORS app tokens", () => {
  // AC-008 - side-effect-contract: light values mirror index.css `:root`.
  it("should mirror the index.css :root --background for light background", () => {
    expect(norm(DEFAULT_THEME_COLORS.light.tokens.background)).toBe(
      norm(cssVar(":root", "background")),
    );
  });

  it("should mirror the index.css :root --primary for light primary", () => {
    expect(norm(DEFAULT_THEME_COLORS.light.tokens.primary)).toBe(
      norm(cssVar(":root", "primary")),
    );
  });

  // AC-008 - side-effect-contract: dark values mirror index.css `.dark`.
  it("should mirror the index.css .dark --background for dark background", () => {
    expect(norm(DEFAULT_THEME_COLORS.dark.tokens.background)).toBe(
      norm(cssVar(".dark", "background")),
    );
  });

  it("should mirror the index.css .dark --border alpha value for dark border", () => {
    // dark border ships with alpha (`oklch(1 0 0 / 10%)`) - it must survive verbatim.
    expect(norm(DEFAULT_THEME_COLORS.dark.tokens.border)).toBe(
      norm(cssVar(".dark", "border")),
    );
  });
});
