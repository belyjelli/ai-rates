import { tr } from "./i18n";
import { layout, MEMBER_URL } from "./layout";

/** Public landing page for the member-only Telegram cascade alert feature. */
export function telegramAlerts(now: number): string {
  return layout({
    title: tr("Crypto liquidation cascade alerts on Telegram"),
    description: tr(
      "Get private Telegram alerts for detected crypto liquidation cascades. Choose up to 30 assets or all, set a $1M–$100M threshold, and choose long, short or both.",
    ),
    path: "/alerts",
    now,
    body: `<section class="hero">
<h1>${tr("Crypto liquidation cascade alerts on Telegram")}</h1>
<p class="lede">${tr("AirRates sends a message when a monitored cascade meets your rules. Each alert includes the cascade size, the liquidated side and a link to the asset's Cascades page.")}</p>
<p class="cta"><a class="btn" href="${MEMBER_URL}member/signup">${tr("Create a free account")}</a> <a href="${MEMBER_URL}member/login">${tr("Log in")}</a></p>
</section>
<section>
<h2>${tr("Choose what to receive")}</h2>
<p>${tr("Watch up to 30 assets or all assets. Set a minimum cascade size from $1M to $100M. Choose long liquidations, short liquidations or both.")}</p>
</section>
<section>
<h2>${tr("Set up in three steps")}</h2>
<p>${tr("Create a free account, open Alerts, and connect your private Telegram chat. The bot sends alerts only to your linked chat; it does not post them to groups.")}</p>
<p class="cta"><a class="btn" href="/liquidations">${tr("Liquidations")}</a></p>
</section>
<p class="dim">${tr("These messages report detected liquidation activity. They are not trade recommendations or predictions.")}</p>`,
  });
}
