import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { EngineIcon } from "@/components/workspace/engine-icon";

describe("EngineIcon", () => {
  // behavior (monochrome: the glyph inherits the current text color, never a brand color)
  it("should render the glyph in the current text color, not a brand color", () => {
    const { container } = render(<EngineIcon engine="postgres" />);
    const svg = container.querySelector("svg");
    // simple-icons render with fill="currentColor" by default - no hard-coded hex/brand fill.
    expect(svg?.getAttribute("fill")).toBe("currentColor");
  });
});
