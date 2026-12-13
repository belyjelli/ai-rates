# Host & database exposure hardening — runbook (P0 #4)

Written 2026-12-13. Covers rebinding the public-postgres listeners to loopback and tightening
`pg_hba`. **Do not run this unattended** — it recreates live database containers and needs the
verification steps at the end. Read the whole thing before the window.

## 1. Why

Four listeners are bound to `0.0.0.0` on HKLab (`epos`):

| Container | Image | Host port → container | Notes |
|---|---|---|---|
| `postgres_container` | `pgvector/pgvector:pg17` | `0.0.0.0:5432 → 5432` | shared DB (16 tenants), superuser `root` |
| `timescaledb_container` | `timescale/timescaledb-ha:pg17` | `0.0.0.0:5437 → 5432` | AirRates market DB (`vaultdeck`) |
| `portainer` | portainer | `0.0.0.0:9443 → 9000`, `0.0.0.0:9023 → 8000` | management UI |
| `pgadmin` | dpage/pgadmin4 | `0.0.0.0:19011 → 80`, `:5057 → 443` | **currently stopped** |

Both databases carry this `pg_hba` tail (SCRAM to the world, SSL off):

```
host    all   all   all   scram-sha-256
```

The provider firewall is what keeps this from being reachable today (external TCP probes time out);
that is fragile — a re-save of the firewall group or a rule change would expose all four. Rebind to
loopback so the app no longer *relies* on the outer firewall.

The dedicated membership DB is already correct and needs no change:
`profitlock-members-postgres` publishes `172.17.0.1:5438 → 5432` (Docker bridge only).

## 2. What the rebind affects (and does not)

Observed client topology (point-in-time `pg_stat_activity`, 2026-12-13):

| Client | How it reaches the DB | Affected by rebind? |
|---|---|---|
| AirRates collector | Docker network `postgres://…@timescaledb_container:5432` (172.27.0.5) | **No** |
| AirRates web role `airates_web` (50 sessions) | Cloudflare Tunnel → origin (socket / docker net) | **No** |
| Other tenants on the shared DB | Unix socket (`docker exec` / host-local) | **No** |
| Anything external | Already dropped by the firewall | **No** (nothing changes) |

Rebinding `0.0.0.0 → 127.0.0.1` only removes the host's *network* listener. Loopback, Unix socket and
the Docker bridge all keep working. The only thing that would break is a client that connects to the
**host's LAN/public IP:port**, and **none is observed**. Confirm this again in the pre-flight step.

## 3. Pre-flight (start of window)

Run on `epos` and keep the output for the record.

```sh
# Are any clients arriving over a non-loopback, non-172.27 address? (expect none)
docker exec timescaledb_container psql -U mmdata -d vaultdeck -Atc \
  "SELECT host(client_addr), usename, count(*) FROM pg_stat_activity GROUP BY 1,2 ORDER BY 3 DESC;"
docker exec postgres_container psql -U root -Atc \
  "SELECT host(client_addr), usename, count(*) FROM pg_stat_activity GROUP BY 1,2 ORDER BY 3 DESC;"

# Save the exact files you are about to edit.
cp -p /srv/postgres/db_compose.yml /srv/postgres/db_compose.yml.bak-$(date +%Y%m%d%H%M)
sudo cp -p /srv/portainer/portainer.yml /srv/portainer/portainer.yml.bak-$(date +%Y%m%d%H%M)
docker compose -f /srv/postgres/db_compose.yml config > /srv/postgres/db_compose.resolved-$(date +%Y%m%d%H%M).yml
```

## 4. Phase 1 — rebind the databases (safe core)

Edit `/srv/postgres/db_compose.yml`. Change only these four lines.

```diff
     ports:
-      - "5437:5432"                    # timescaledb service
+      - "127.0.0.1:5437:5432"
```

```diff
     ports:
-      - "5432:5432"                    # postgres service
+      - "127.0.0.1:5432:5432"
```

While you are here, fix pgadmin (it is stopped, so harmless — but it must not come back exposed):

```diff
     ports:
-      - "19011:80"
-      - "${PGADMIN_PORT_HTTPS:-5057}:443"
+      - "127.0.0.1:19011:80"
+      - "127.0.0.1:${PGADMIN_PORT_HTTPS:-5057}:443"
```

Apply — this recreates `timescaledb` and `postgres` (a rewrite of their port mapping forces a
recreate; expect a few seconds of downtime on each):

```sh
cd /srv/postgres
docker compose up -d
docker compose ps
```

## 5. Phase 1 — rebind Portainer (root)

`/srv/portainer/portainer.yml` is root-owned (session user cannot read it). Change its two port
mappings to loopback — the internal targets are `9000` and `8000` as shown by `docker ps`:

```diff
-      - "9443:9000"
-      - "9023:8000"
+      - "127.0.0.1:9443:9000"
+      - "127.0.0.1:9023:8000"
```

```sh
cd /srv/portainer
sudo docker compose up -d
docker ps --format '{{.Names}} {{.Ports}}' | grep portainer
```

## 6. Verify Phase 1

```sh
# Listeners must now be 127.0.0.1 / [::1] only — not 0.0.0.0 / [::].
ss -ltnp | grep -E ':5432|:5437|:9443|:9023' || echo "no exposed listeners"

# Containers healthy again.
docker ps --format '{{.Names}}\t{{.Status}}\t{{.Ports}}' | grep -E 'timescaledb|postgres_container|portainer'

# Clients still connect: the collector's freshness and the site.
#  - AirRates /insights (or /v1/health) returns 200.
#  - collector `bybit:walls`/`fetch` still read (or watch `collector_runs` for a fresh row).
docker exec timescaledb_container psql -U mmdata -d vaultdeck -Atc \
  "SELECT count(*) FROM collector_runs WHERE started_at > now() - interval '10 minutes';"
```

If any listener is still `0.0.0.0`, you edited the wrong file or the container was not recreated —
stop, do not continue to Phase 2.

## 7. Phase 2 — tighten `pg_hba` (second order, do after observation)

Phase 1 already closes the internet path, so this is defense-in-depth and can wait a few days. The
goal: replace the catch-all SCRAM rule with the one subnet that legitimately needs TCP access —
the `postgres_postgres` bridge (`172.27.0.0/16`).

**Pre-requisite:** re-run the two `pg_stat_activity` queries from §3 several times over a normal day
and confirm every TCP `client_addr` falls inside `172.27.0.0/16`. If you see clients from `172.17.x`
or another bridge, add those CIDRs too before proceeding.

For each database (same file content in both `PGDATA` dirs):

```diff
 local   all   all                       trust
 host    all   all   127.0.0.1/32        trust
 host    all   all   ::1/128             trust
 local   replication   all               trust
 host    replication   all   127.0.0.1/32 trust
 host    replication   all   ::1/128     trust
-host    all   all   all                 scram-sha-256
+host    all   all   172.27.0.0/16       scram-sha-256
```

```sh
# postgres_container (PGDATA /data/postgres)
docker exec postgres_container sed -i 's/^host    all             all             all             scram-sha-256$/host    all             all             172.27.0.0\/16       scram-sha-256/' /data/postgres/pg_hba.conf
docker exec postgres_container psql -U root -c "SELECT pg_reload_conf();"

# timescaledb_container (PGDATA /data/postgrestimesc)
docker exec timescaledb_container sed -i 's/^host    all             all             all             scram-sha-256$/host    all             all             172.27.0.0\/16       scram-sha-256/' /data/postgrestimesc/pg_hba.conf
docker exec timescaledb_container psql -U mmdata -d vaultdeck -c "SELECT pg_reload_conf();"
```

Verify a working password login still succeeds over the bridge (collector path) and that a loopback
session is still `trust`:

```sh
docker exec timescaledb_container psql -U mmdata -d vaultdeck -Atc "SELECT 'loopback ok';"
# then confirm a fresh collector run appears within 10 minutes (see §6).
```

## 8. Rollback

```sh
cd /srv/postgres
cp -p db_compose.yml.bak-<ts> db_compose.yml    # restores 0.0.0.0 mappings
docker compose up -d
# pg_hba rollback: put the `host all all all scram-sha-256` line back, then pg_reload_conf().
```

## 9. Provider firewall (separate, owner/network)

Even after the rebind, confirm the outer firewall drops `5432/5437/9443/9023` from the internet so a
future compose change can't silently re-expose them. This lives in the hosting provider's firewall UI,
not on the host, so it needs the account owner. Record the rule set in this section once checked.

## 10. Open decisions (before/at the window)

1. **Portainer access model.** Once loopback-only, Portainer is reachable only via SSH tunnel
   (`ssh -L 9443:127.0.0.1:9443 …`). Confirm that is the intended admin path (it should be).
2. **pgadmin.** Stopped and now loopback-on-wake. Decide whether to keep it at all; if yes, use an
   SSH tunnel like Portainer.
3. **`trust` on loopback/socket.** Both DBs trust any local socket session without a password. That is
   a deliberate convenience for `docker exec`/host jobs; flag if you want SCRAM everywhere (larger,
   separate change — the collector, backup scripts and tenants all authenticate as it today).
4. **pg_hba subnet breadth.** `172.27.0.0/16` is the observed bridge; tighten to the exact per-network
   `172.27.0.0/24` if nothing else ever uses the wider space (verify with `docker network inspect`).
