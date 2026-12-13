import { describe, expect, test } from "bun:test";
import { TIMELINE_CSS } from "./timeline";

/**
 * The rail is a layout, not a picture, so these read the rules that keep it one line: the columns
 * come from the list and not from the entry, and the line covers the padding between two entries.
 * The way it broke (owner, 2026-12-13: the rail stepped sideways between Dec 1 and Nov 30) was
 * exactly an entry sizing its own first column.
 */
describe("the activity-log timeline", () => {
  test("every entry takes its columns from the list, so the rail is straight", () => {
    // The list holds the shared time column...
    expect(TIMELINE_CSS).toContain("grid-template-columns:max-content var(--tl-rail,20px)");
    // ...and each entry spans it with a subgrid, not a grid of its own.
    expect(TIMELINE_CSS).toContain("grid-template-columns:subgrid");
    // A browser without subgrid falls back to the old per-entry columns, which still reads.
    expect(TIMELINE_CSS).toContain("grid-template-columns:auto var(--tl-rail,20px)");
  });

  test("the line reaches the next dot through both entries' padding", () => {
    expect(TIMELINE_CSS).toContain("bottom:calc(-10px - 2*var(--tl-pad))");
  });
});
