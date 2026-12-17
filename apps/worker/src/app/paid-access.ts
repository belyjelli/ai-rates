import postgres from "postgres";

/**
 * Whether a member pass belongs to a member with an active PAID grant.
 *
 * The member tabs of /liquidations and the DeFi yield data they show are Insights-plan features
 * ($95/month). A current member pass proves only that the reader is signed in (free accounts and
 * trials included); this asks the membership database whether an unrevoked, now-current
 * `members.insight_grants` row exists for the member behind the pass. It reuses
 * `settled_insights.can_read_mentions(bytea)`, the SECURITY DEFINER function applied by
 * profitlock-member payment-service/deploy/mentions-access.sql: it requires both a current member
 * pass (`members.insight_passes`, scope member) and an active grant (any paid tier; the Insights
 * plan is the $95 tier, API/capital are paid too). Fails shut when the function is absent or the
 * membership database is unreachable, so an unpaid reader never sees paid data.
 */
export async function readPaidAccess(
  connection: string,
  hashHex: string,
  ctx: { waitUntil(promise: Promise<unknown>): void },
): Promise<boolean> {
  const db = postgres(connection, { max: 1, fetch_types: false, connect_timeout: 3 });
  try {
    const [row] = await db<{ allowed: boolean }[]>`
      SELECT settled_insights.can_read_mentions(decode(${hashHex}, 'hex')) AS allowed`;
    return row?.allowed === true;
  } catch {
    return false;
  } finally {
    ctx.waitUntil(db.end({ timeout: 3 }));
  }
}
