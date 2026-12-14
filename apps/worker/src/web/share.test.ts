import { describe, expect, test } from "bun:test";
import { withLocale } from "./i18n";
import { referralHandoffScript, shareScript } from "./share";

const SHARE_SCRIPT = shareScript();

/**
 * The share script runs in the browser, so these read it as text. What each guards was a real fault: the
 * sentiment page's chart is a bare <svg>, and the card came out with an empty plot and the caption as its title.
 */
describe("the masthead's chart button", () => {
  test("parses, and holds no template literal for the page to interpolate by accident", () => {
    expect(() => new Function(SHARE_SCRIPT)).not.toThrow();
    expect(SHARE_SCRIPT).not.toContain("${");
  });

  test("its words follow the page's language, and the script still parses in every one", () => {
    const zh = withLocale("zh", shareScript);
    expect(() => new Function(zh)).not.toThrow();
    expect(zh).not.toContain("${");
    expect(zh.toLowerCase()).not.toContain("</script");
    expect(SHARE_SCRIPT).toContain('"Cite this page"');
    expect(zh).not.toContain('"Cite this page"');
  });

  test("judges an element visible by its box, since an SVG has no offsetWidth", () => {
    const shown = SHARE_SCRIPT.slice(
      SHARE_SCRIPT.indexOf("const shown ="),
      SHARE_SCRIPT.indexOf("const W = 1600"),
    );
    expect(shown).toContain("getBoundingClientRect()");
    expect(shown).not.toContain("offsetWidth");
  });

  test("a chart can name itself and hand over its y-axis, and its caption becomes the subtitle", () => {
    expect(SHARE_SCRIPT).toContain("fig.dataset.shareTitle");
    expect(SHARE_SCRIPT).toContain("fig.dataset.shareY");
    expect(SHARE_SCRIPT).toContain('$("figcaption", fig)');
  });

  test("a plot drawn in HTML counts as a chart, and is painted from its boxes", () => {
    // The levels ladder (levels.ts) has no SVG: without this the button was disabled on both tabs.
    expect(SHARE_SCRIPT).toContain('$("[data-share-plot]", f)');
    expect(SHARE_SCRIPT).toContain('".fchart-plot, [data-share-plot]"');
    expect(SHARE_SCRIPT).toContain("paintHtml(g, p, x0, y, w, h)");
  });

  test("only HTML labels are laid over a plot: an SVG's own shapes are not labels", () => {
    expect(SHARE_SCRIPT).toContain("l instanceof HTMLElement");
    expect(SHARE_SCRIPT).not.toContain('for (const l of $$(":scope > :not(svg)", p))');
  });
});

describe("a signed-in member's referral code", () => {
  test("the share link carries no source tag, and the member's code only when there is one", () => {
    expect(SHARE_SCRIPT).not.toContain('searchParams.set("ref", "x")');
    expect(SHARE_SCRIPT).toContain('searchParams.set("rc", code)');
    expect(SHARE_SCRIPT).toContain("airrates_member=1");
    expect(SHARE_SCRIPT).toContain("https://member.airrates.net/api/referral");
    expect(SHARE_SCRIPT).toContain("T.referral.replace");
    expect(SHARE_SCRIPT).toContain("data-share-referral");
  });

  test("the handoff script carries the code from a shared page to the member sign-up links", () => {
    const script = referralHandoffScript();
    expect(() => new Function(script)).not.toThrow();
    expect(script).not.toContain("${");
    expect(script).toContain("sessionStorage.setItem(KEY, code)");
    expect(script).toContain('u.searchParams.set("ref", code)');
    expect(script).toContain('a[href*="member.airrates.net/member/signup"]');
    expect(script).toContain("airrates_member=1");
  });
});
