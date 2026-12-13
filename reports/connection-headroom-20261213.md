# Connection headroom on the market database — diagnosis and plan (P0 #6)

Written 2026-12-13. Scope: `timescaledb_container`, database `vaultdeck`, the one the public site, the
collector and the member and strategy Workers share with other tenants.

**The instruction this plan follows:** keep the public site's pool at its width, use timeouts so idle
sessions cannot stack up, keep room for genuine external connections, and be ready for a large flow of
visitors.

**What has been applied (2026-12-13):** step B. The role `pl_members_market` exists, and the member
and strategy Workers' market binding has used it since 07:59:11 UTC. Steps A, C and D have not been
applied. The measurements in §1 and §2 were taken before the switch and show the state it changed.

Every number below was measured on 2026-12-13 as the database
superuser (`psql -U root`); a non-superuser session blanks out other sessions' addresses and states,
which is how an earlier reading of this system was wrong (see the hardening runbook's correction).

## 1. What was measured

| Item | Value | Source |
|---|---|---|
| PostgreSQL | 17.11 | `version()` |
| `max_connections` | 100 | `pg_settings` |
| `superuser_reserved_connections` / `reserved_connections` | 3 / **0** | `pg_settings` |
| Client backends in use | 62 in one sample; about 95 at the busiest (a count of 100 sessions, of which 5 were background processes) | `pg_stat_activity` |
| `airates_web` sessions | 50 in every sample, 56 once | `pg_stat_activity` |
| `airates_web` running a query | 0–2 in 8 samples 5 s apart; 8 once | same |
| `airates_web` longest idle time | 34 s | same |
| `airates_web` idle-session kills | 7 in the last 24 h of retained log | database log |
| `log_connections` | off | `pg_settings` |
| Host memory | 29.3 GB total, 15.4 GB available, 8 GB swap (0.3 GB used) | `free -m` |
| Market database container memory | 10.9 GB, no container limit | `docker stats` |

**The ceiling came within two or three slots.** The busiest sample held about 95 client backends
against 97 available to ordinary roles. Three more ordinary connections at that moment and the next
one would have been refused, together with a backup, the publisher or an administrator's login,
because nothing is reserved for any role. No refusal was found in the log, and `log_connections` is
off, so a refusal would not have been recorded there.

## 2. Who holds the connections

| Role | Sessions | Where they come from | Timeouts | Cap |
|---|---|---|---|---|
| `airates_web` | 50 (56 once) | Hyperdrive `airrates-deck`, pool 50 — the public site | statement 10 s, lock 3 s, idle in transaction 15 s, idle session 5 min, read-only | 60 |
| `mmdata` | 5–7 | `postgres.js` sessions, idle up to 587 s (§4, finding 2) | **none** | **none** |
| `mmdata` | 5–10 | collector pool (`MaxConns = 10`, `collector/cmd/collector/main.go`) | none, by design | none |
| `mmdata` | 1 | TimescaleDB background job scheduler | — | — |
| `hkg_kl`, `alphamanager`, `mormexplorer` | 9, 3, 2 | other tenants' applications, Unix socket | none | none |
| `airates_grafana`, `profitlock_payment_monitor`, `settled_analysis`, `settled_publisher` | 1–3 each | monitors and jobs | — | 3, 3, 1, 1 |

Every Hyperdrive session on this database, for both roles, arrives from `172.27.0.1`, the gateway of
the Docker network. That is the host's published port `5437` forwarding into the container.

## 3. Why the public site's idle sessions stay, and why that is acceptable

The pool at 50 is doing what it was sized to do. The site's own record (`deploy/hklab/README.md`,
"Hyperdrive pool and the web role") measured 0–25 connections running a query at once on 2026-12-12,
and the project's query-timeout work was about queries that outlive their page, which the 10-second
statement timeout now ends. A pool holds its connections open between requests so a burst does not
pay for reconnecting.

The role's `idle_session_timeout` of 5 minutes is in force and fires only in a true lull (7 times in
24 h). Between requests Hyperdrive spreads queries across its connections, so each one is used again
within about half a minute and never reaches five idle minutes. Hyperdrive has no setting for this:
`wrangler hyperdrive update` (4.131.1) offers no idle or lifetime option.

So a shorter idle timeout is the only lever on those sessions, and it is a poor one:

- It fires in proportion to how short it is set, not to how idle the site is.
- A connection the database kills is one Hyperdrive believes is open. The query that lands on it next
  fails, and the Worker has no retry for a lost connection: it answers 503 and relies on the edge
  cache (`apps/worker/src/app/app.test.ts`, "connection terminated").
- It frees memory during lulls, when there is no pressure to relieve, and does nothing during a busy
  period, which is the only time the ceiling is at risk.

**Decision in this plan:** the public site keeps its pool at 50 and its current timeouts. The problem
is solved by guaranteeing room for everyone else (§5, steps C and D) rather than by shrinking what
the site holds.

## 4. Where the exposure actually is

1. **Nothing is reserved.** `reserved_connections` is 0, so when ordinary roles fill the instance,
   a backup, the publisher, the payment monitor or an administrator's login is refused along with
   everyone else. PostgreSQL 17 can reserve slots for named roles; this database has none.
2. **A second, untimed pool runs as the collector's writable role.** The member and strategy Workers
   bind `MARKET_HYPERDRIVE` to Hyperdrive `member-dashboard` (`profitlock-member/wrangler.jsonc`,
   `wrangler.strategies.jsonc`). That configuration logs in as `mmdata`, is 20 wide, has caching off,
   and reaches the database through `hub.msbit.cn:29092`. `mmdata` has no timeout and no cap, so:
   - its connections have nothing to end them when idle;
   - a slow query there is never stopped, and holds a pool connection for as long as it runs;
   - the role can write to every table the collector can.
   The `postgres.js` sessions in §2 match this pool. That link is inferred from the client name and
   the configuration, not proven per session; the database does not record which Hyperdrive sent a
   connection.
3. **The collector shares that role.** `mmdata` is also the collector's pool and the login the
   TimescaleDB job scheduler uses. Timeouts cannot be given to it alone: a role setting applies to
   every login of that role, and the scheduler sits idle between job ticks. The collector's role is
   therefore capped, not timed.
4. **Three tenants' roles are unlimited and untimed.** `hkg_kl`, `alphamanager` and `mormexplorer`
   observed 9, 3 and 2 sessions. None of them is the cause today; each of them alone could fill the
   instance.

The membership database (`profitlock-members-postgres`) is healthy on this measure: limit 100, 20 in
use, and every role capped at 10 or 2.

## 5. The plan

Steps A and B need no restart. Step C needs one restart of the market database and belongs in the
maintenance window. Each step is reversible on its own.

### Step A — make refusals visible (reload only)

```sql
ALTER SYSTEM SET log_connections = on;
SELECT pg_reload_conf();
```

From then on the log records each login, each refusal (`remaining connection slots are reserved`,
`too many connections for role`) and each idle-session kill. Check first how the container's logs are
rotated (`docker inspect -f '{{json .HostConfig.LogConfig}}' timescaledb_container`), because a tenant
that reconnects per request makes this setting chatty. Undo with
`ALTER SYSTEM RESET log_connections; SELECT pg_reload_conf();`.

### Step B — give the member and strategy market binding its own role (no restart)

**Status, 2026-12-13: complete.** The Hyperdrive configuration was repointed at 07:59:11 UTC and the
two Workers ran on the new login without an error. Step B5 below records what was verified.

This is where a timeout belongs. The binding serves `memberApi`, `livePassApi` and the every-minute
cascade watch in `profitlock-member/src/index.ts`, and `runStrategies` in `src/strategy-worker.ts`.
Tracing those call sites showed it is not read-only. The Workers read eleven tables, and they write
one: `issueLivePass` (`src/db-live.ts`) deletes a member's expired and replaced live passes and
inserts the new one in `public.live_watch`, on the market database, because the public site checks
that table. A purely read-only role would have refused the pass, and the Worker would have answered
503 for every live pass.

1. **The grant list.** Done. It is in `profitlock-member/payment-service/deploy/market-role.sql`, each
   line tied to the call site that needs it.
2. **The role, `pl_members_market`.** Created by `payment-service/scripts/market-role.sh create`:
   `SELECT` on the eleven tables; on `live_watch`, `SELECT` on the three columns its own statements
   read, `INSERT` on the six it writes, and `DELETE`; `statement_timeout` 10 s, `lock_timeout` 3 s,
   `idle_in_transaction_session_timeout` 15 s, `idle_session_timeout` 5 min; connection limit 30 for a
   pool of 20. Its password is in the Keychain as `profitlock/member/market-role`.
3. **The check.** `payment-service/scripts/market-role.sh check` runs as the role on the market
   database: every statement shape the Workers send, the live-pass statements in a transaction that is
   rolled back, and six writes and reads that must be refused. It passed on 2026-12-13. The slowest
   shape was the universe query at 24 ms over 18,085 fresh markets; the next slowest was 10 ms. The
   10-second limit is more than 400 times the slowest, and below the 15 s Hyperdrive waits.

   Unlike the public site's role, this one has no read-only default, because
   `default_transaction_read_only` would refuse the live pass. The grants are the boundary: the role
   can write to `live_watch` and to nothing else.
4. **Repoint the Hyperdrive configuration. Done at 07:59:11 UTC.** Its id did not change, so neither
   Worker was redeployed; host, port, database, the pool of 20, caching and TLS verification were the
   same before and after. Before the change the role's login was tested through the configuration's
   own address, `hub.msbit.cn:29092`, from a computer outside the host: it succeeded, the server named
   itself as the market database's container, and a forbidden read was refused.

   ```sh
   bun x --bun wrangler hyperdrive update 1daa762ccb5744ed975b006ee1f622a4 \
     --origin-user pl_members_market \
     --origin-password "$(security find-generic-password -s profitlock/member/market-role -a hesdx -w)"
   ```

   The password came from the Keychain by command substitution, so it was never typed and did not
   enter a shell history. It was in that process's arguments for the few seconds the command ran.
5. **Verified after the repoint:**
   - The strategy service's run at 08:02:49 UTC finished with outcome `ok` and no exception, and
     `members.paper_state` shows both strategies' forward books run at that time with no error.
   - The cascade watch ran six times (08:00 to 08:05 UTC), each with outcome `ok`. It logs only on
     failure and logged nothing.
   - The database opened connections under `pl_members_market` eight seconds after the change. Six
     minutes later it held six, and no `postgres.js` session was left under `mmdata`: the pool had
     moved over and the old connections were gone.
   - The database log has no refused statement and no failed login for the role.
   - Not exercised: the members' signals pages and a live pass, which need a signed-in member. Their
     statements were run as the role by the check in step B3.

Rollback: repoint the configuration to `mmdata` with the collector's password.

After this step the member and strategy Workers no longer use a role that can write every table, a
query of theirs ends after 10 seconds, and `mmdata` belongs to the collector alone, which makes its
cap (step C4) safe to set.

### Step C — reserve slots and raise the ceiling (one restart)

Both settings are fixed at server start (`context: postmaster`).

```sql
ALTER SYSTEM SET max_connections = 200;
ALTER SYSTEM SET reserved_connections = 10;
```

Restart the market database (`docker compose -f /srv/postgres/db_compose.yml restart timescaledb`).
Hyperdrive and the collector reconnect on their own. Do it while the settled-insights copy is not
mid-batch; it resumes by itself if interrupted.

Then, once the database is back:

```sql
-- C3. The connections that must never be refused.
GRANT pg_use_reserved_connections TO
  settled_publisher, settled_analysis, profitlock_payment_monitor, airates_grafana;

-- C4. Caps. mmdata only after step B has moved the member and strategy pool off it.
ALTER ROLE mmdata CONNECTION LIMIT 30;        -- collector pool 10, scheduler 1, host jobs
```

`ALTER SYSTEM` writes `postgresql.auto.conf` inside the data directory, so the settings survive the
container being recreated.

The other applications' roles (`hkg_kl`, `alphamanager`, `mormexplorer`) are not capped or timed. That
is the owner's decision of 2026-12-13: they are not used often. What protects the named roles against
them is the ten reserved slots, not a cap.

### Step D — alert on free slots

Grafana reads this database as `airrates_grafana`. Its existing rule fires when the public site's
pool is 80% busy. Add a rule that fires when free slots stay below 10 for five minutes:

```sql
WITH used AS (
  SELECT count(*) AS n
  FROM pg_stat_activity a JOIN pg_roles r ON r.oid = a.usesysid
  WHERE a.backend_type = 'client backend' AND NOT r.rolsuper
)
SELECT (SELECT setting::int FROM pg_settings WHERE name = 'max_connections')
     - (SELECT setting::int FROM pg_settings WHERE name = 'superuser_reserved_connections')
     - (SELECT setting::int FROM pg_settings WHERE name = 'reserved_connections')
     - used.n AS free
FROM used;
```

## 6. The budget this produces

With `max_connections` 200 (decided 2026-12-13), `reserved_connections` 10 and
`superuser_reserved_connections` 3, ordinary roles have 187 slots and the four named roles always have
10 more.

| Role | Cap | Note |
|---|---|---|
| `airates_web` | 60 | public site, pool 50 |
| `pl_members_market` | 30 | member and strategy Workers, pool 20 |
| `mmdata` | 30 | collector, scheduler, host jobs |
| `hkg_kl`, `alphamanager`, `mormexplorer` | none | other applications; left as they are by the owner's decision |
| **Sum of the three caps** | **120** | the AirRates roles together can take 120 of the 187 ordinary slots |

Memory: the project's own figure is about 42 MB of private memory per web connection
(`deploy/hklab/README.md`), so 200 connections all busy at once would hold about 8.4 GB against
15.4 GB available. The caps hold the three AirRates roles at 120 connections or fewer whatever happens.
The other applications' roles are unlimited, so the ceiling, and not a sum of caps, is what bounds
them. This host has a history of memory faults (`postgres-cvd-incident-20261213.md`), which is the
reason to keep an eye on the memory figure in §8 once the ceiling is raised.

## 7. Behaviour under a large flow of visitors

- **Public site.** 50 connections are twice the busiest concurrency measured (25 on 2026-12-12).
  Beyond 50 concurrent queries Hyperdrive queues requests, and the Worker already answers a busy
  database with `retry-after` and serves the edge cache's copy (`apps/worker/src/app/edge-cache.ts`,
  `load-shed.ts`). A surge on the site is bounded at 60 sessions, so it cannot take slots from the
  member site, the collector or the tenants.
- **Member and strategy Workers.** Bounded at 30 after step B, and timed, so a slow query cannot hold
  the pool.
- **Everything else.** The publisher, the payment monitor, analysis and Grafana can always connect.

## 8. Verification

After step B: `pg_stat_activity` shows no `postgres.js` session under `mmdata`, and `pl_members_market`
carries the member and strategy pool.

After step C:

```sql
SELECT name, setting FROM pg_settings
WHERE name IN ('max_connections', 'reserved_connections', 'superuser_reserved_connections');
SELECT rolname, rolconnlimit FROM pg_roles WHERE rolcanlogin ORDER BY 1;
SELECT r.rolname, r.rolsuper, count(*)
FROM pg_stat_activity a JOIN pg_roles r ON r.oid = a.usesysid
WHERE a.backend_type = 'client backend' GROUP BY 1, 2 ORDER BY 3 DESC;
```

Then `/v1/health` on the public site answers 200, `collector_runs` gains a new row within ten
minutes, and the public site, a member login and one strategy cron run all succeed.

Also compare the memory the database container holds before and after the ceiling is raised
(`docker stats --no-stream timescaledb_container`, and `free -m` on the host), at the same time of day.
It was 10.9 GB with about 62 connections on 2026-12-13.

## 9. Rollback

| Change | Undo |
|---|---|
| `log_connections` | `ALTER SYSTEM RESET log_connections; SELECT pg_reload_conf();` |
| `pl_members_market` | Repoint Hyperdrive `member-dashboard` to `mmdata`; drop the role once no session uses it |
| `max_connections`, `reserved_connections` | `ALTER SYSTEM RESET` each, restart |
| Caps | `ALTER ROLE <role> CONNECTION LIMIT -1;` |
| Reserved-role grant | `REVOKE pg_use_reserved_connections FROM <role>;` |

## 10. Decisions needed

1. ~~Step C's ceiling.~~ **Decided 2026-12-13: 200.**
2. ~~Caps on the three other applications' roles.~~ **Decided 2026-12-13: none.** They are not used
   often, so their roles stay unlimited and untimed.
3. ~~Repoint the member and strategy market binding to `pl_members_market` (step B4).~~ **Done
   2026-12-13, 07:59:11 UTC.**
4. **Which roles may use the reserved slots (C3).** The proposed list is the publisher, analysis, the
   payment monitor and Grafana. Add a backup login when one exists.
5. **Who runs the window.** Step C restarts the market database for a few seconds.

## Related correction

`host-db-hardening-20261213.md` in this directory first told the operator to bind the market
database's port to loopback. The addresses measured for this plan show that both Hyperdrive pools
reach it through that port, so that step was withdrawn and replaced with a source restriction.
