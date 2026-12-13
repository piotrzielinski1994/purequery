import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach } from "vitest";

// A few tests opt into `@vitest-environment node` (build-level guards with no
// DOM). The DOM stubs below reference jsdom globals, so skip them when there is
// no document - guarding here keeps those node tests from crashing on import.
const hasDom = typeof document !== "undefined";

// The full suite saturates the CPU (jsdom per file), so a findBy* that needs
// more than the default 1s under load failed while it passed in isolation.
configure({ asyncUtilTimeout: 5000 });

// CodeMirror measures text in a rAF through Range.getClientRects /
// getBoundingClientRect, which jsdom lacks: a measure landing while a slow test
// was still mounted threw "textRange(...).getClientRects is not a function".
if (hasDom && !Range.prototype.getClientRects) {
  Range.prototype.getClientRects = () =>
    ({
      length: 0,
      item: () => null,
      [Symbol.iterator]: [][Symbol.iterator],
    }) as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
}

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

if (!("ResizeObserver" in globalThis)) {
  globalThis.ResizeObserver =
    ResizeObserverStub as unknown as typeof ResizeObserver;
}

if (hasDom && !Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {};
}

if (hasDom && !navigator.clipboard) {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: () => Promise.resolve() },
  });
}

if (hasDom) {
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList;
}

if (hasDom) {
  const measure = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function getBoundingClientRect(
    this: Element,
  ) {
    return this.hasAttribute("data-separator")
      ? new DOMRect(-10_000, -10_000, 0, 0)
      : measure.call(this);
  };
}

afterEach(() => {
  cleanup();
});
