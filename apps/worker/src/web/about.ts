import type { Overview } from "../app/data";
import { helpHeading } from "./help";
import { tr } from "./i18n";
import { installBlock } from "./install";
import { layout } from "./layout";

/**
 * What airrates is for, in two parts: the mission and the vision. The release history that used to
 * sit below them is on its own page now (`web/press.ts`, /press-releases), linked from the footer menu.
 */
export function about(data: { overview: Overview; now: number }): string {
  const { overview, now } = data;

  return layout({
    title: tr("About"),
    description: tr("The mission and vision behind airrates."),
    path: "/about",
    overview,
    now,
    // The install offer sits on top of the title: a button on a tablet or wider, a banner on a phone.
    body: `${installBlock()}
${helpHeading("h1", tr("About airrates"), "about", `<p>${tr("The mission and vision behind airrates.")}</p>`)}
<section>
<div class="section-head"><h2>${tr("Mission")}</h2></div>
<p>${tr("airrates is a funding-rate screener for perpetual futures. It reads funding from each exchange's public API every minute and shows where holding the same asset long on one exchange and short on another collects the gap between their rates, and what that has actually paid.")}</p>
</section>
<section>
<div class="section-head"><h2>${tr("Vision")}</h2></div>
<p>${tr("To make the cost of holding a position visible wherever it is paid, so a reader can compare venues on what actually settled rather than on what a screen promises.")}</p>
</section>`,
  });
}
