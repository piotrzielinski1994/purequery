import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (relative: string) =>
  readFileSync(resolve(process.cwd(), relative), "utf8");

describe(".env feature docs (AC-015)", () => {
  // AC-015, TC-029 - behavior (shipped docs)
  it("should name .env token support in README Features, the frontend-resolution gotcha in CLAUDE.md and a decision row in docs/adr.md", () => {
    const readmeFeatures =
      read("README.md")
        .split(/^## Features$/m)[1]
        ?.split(/^## /m)[0] ?? "";

    expect(readmeFeatures).toContain("{{process.env.");
    expect(readmeFeatures).toMatch(/gitignore/i);
    expect(read("CLAUDE.md")).toContain("{{process.env.");
    expect(read("docs/adr.md")).toMatch(/^\|.*\.env.*\|$/m);
  });
});
