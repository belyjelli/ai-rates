# Host & database exposure hardening — runbook (P0 #4)

Written 2026-12-13. Covers closing the publicly bound listeners and tightening `pg_hba`.
**Do not run this unattended** — it recreates live database containers and needs the verification
steps at the end. Read the whole thing before the window.

> **CORRECTION, 2026-12-13: do not bind the market database's port to loopback.** The first version of
> this runbook said no client reaches the databases through the host's port mapping and told the
> operator to change `"5437:5432"` to `"127.0.0.1:5437:5432"`. That was wrong. The check had been run as
> `mmdata`, and PostgreSQL blanks out other sessions' addresses for a role that is not a superuser, so
> every address read as "(socket)". Run as the superuser, all 50 `airates_web` sessions and the
> Workers' `mmdata` sessions show the source `172.27.0.1`, the gateway of the Docker network: they come
> in through the host's published port `5437`. Binding that port to `127.0.0.1` would have cut the
> public site, the member site and the strategy service off from their market data. The market
> database is now restricted by source instead (§4b), and the pre-flight runs as the superuser (§3).
> The measurements are in [`connection-headroom-20261213.md`](connection-headroom-20261213.md).

## 1. Why

Four listeners are bound to `0.0.0.0` on HKLab (`epos`):

| Container | Image | Host port → container | Notes |
|---|---|---|---|
| `postgres_container` | `pgvector/pgvector:pg17` | `0.0.0.0:5432 → 5432` | shared DB (16 tenants), superuser `root` |
| `timescaledb_container` | `timescale/timescaledb-ha:pg17` | `0.0.0.0:5437 → 5432` | AirRates market DB (`vaultdeck`) |
| `portainer` | portainer | `0.0.0.0:9443 → 9000`, `0.0.0.0:9023 → 8000` | management UI |
| `pgadmin` | dpage/pgadmin4 | `0.0.0.0:19011 → 80`, `:5057 → 443` | **currently stopped** |

Both databases end `pg_hba` with the same rule, which accepts a password login from any address. In
the file the fields are separated by single spaces:

```
host all all all scram-sha-256
```

The market database requires TLS for a network login (`ssl = on`); whether the shared instance
enforces TLS has not been checked.

The provider firewall is what keeps this from being reachable today (external TCP probes time out);
that is fragile — a re-save of the firewall group or a rule change would expose all four.

Two of the listeners carry live traffic through that mapping and cannot simply be moved to loopback
(measured 2026-12-13 as the database superuser; details in §2):

- **`timescaledb_container` (`5437`)** is reached by both Hyperdrive pools — the public site's and the
  member and strategy Workers' — from `172.27.0.1`, the gateway of the Docker network. It keeps its
  port and is restricted by source (§4b).
- **`postgres_container` (`5432`)** showed only Unix-socket sessions in one sample. Whether any
  application reaches it over the network is not established; §3 settles that with repeated samples
  before anything is changed.

The dedicated membership DB is already correct and needs no change:
`profitlock-members-postgres` publishes `172.17.0.1:5438 → 5432` (Docker bridge only).

## 2. What clients reach the databases, and how

Observed on the market database (`pg_stat_activity` as the superuser, 2026-12-13):

| Client | How it reaches the DB | Source address seen by PostgreSQL |
|---|---|---|
| Public site, role `airates_web` (50 sessions) | Hyperdrive → host's published port `5437` | `172.27.0.1` |
| Member and strategy Workers, role `mmdata` | Hyperdrive → host's published port `5437` | `172.27.0.1` |
| AirRates collector, role `mmdata` | Docker network, `timescaledb_container:5432` | `172.27.0.5`, `172.27.0.2` |
| Grafana | host | `172.27.0.1` |
| Other tenants (`hkg_kl`, `alphamanager`, `mormexplorer`) | Unix socket on the market instance | none |
| Anything external | dropped by the provider firewall | none observed |

On the host, ten established connections to port `5437` had `127.0.0.1` as their peer at the time of
the sample, while PostgreSQL counted 56 sessions from `172.27.0.1` (50 `airates_web`, 5 `mmdata`, 1
Grafana). Which container makes the others is not identified; that needs root (`conntrack`) and is not
needed for the steps below.

What follows from this: **the market database's port `5437` must stay published on the host's own
addresses.** Moving it to `127.0.0.1` breaks every Hyperdrive session that arrives by the gateway.
Closing it to the internet is done at the host firewall instead (§4b).

## 3. Pre-flight (start of window)

Run on `epos` and keep the output for the record.

```sh
# 1. Which addresses do clients arrive from? Run as the SUPERUSER: a lesser role sees every other
#    session's address as empty and reads a network client as a socket one.
docker exec timescaledb_container psql -U root -d vaultdeck -Atc \
  "SELECT coalesce(host(client_addr),'(unix socket)'), usename, application_name, count(*)
   FROM pg_stat_activity WHERE backend_type = 'client backend' GROUP BY 1,2,3 ORDER BY 4 DESC;"

# 2. The same for the shared instance. Repeat it several times across a normal day: one sample
#    has only shown Unix-socket sessions, and a client that connects over the network for a few
#    minutes a day would be missed by a single look.
docker exec postgres_container psql -U root -Atc \
  "SELECT coalesce(host(client_addr),'(unix socket)'), usename, application_name, count(*)
   FROM pg_stat_activity WHERE backend_type = 'client backend' GROUP BY 1,2,3 ORDER BY 4 DESC;"

# 3. Save the exact files you are about to edit.
cp -p /srv/postgres/db_compose.yml /srv/postgres/db_compose.yml.bak-$(date +%Y%m%d%H%M)
sudo cp -p /srv/portainer/portainer.yml /srv/portainer/portainer.yml.bak-$(date +%Y%m%d%H%M)
docker compose -f /srv/postgres/db_compose.yml config > /srv/postgres/db_compose.resolved-$(date +%Y%m%d%H%M).yml
```

Stop if step 2 shows any address other than `(unix socket)` and `127.0.0.1`: that application reaches
the shared instance through the port mapping, and the same source restriction as §4b applies to it
before its port may be bound to loopback.

## 4. Phase 1 — close the shared instance and pgadmin to loopback

**The market database's line is not changed.** Leave `- "5437:5432"` exactly as it is, for the reason
in §2; it is handled by §4b instead.

Edit `/srv/postgres/db_compose.yml`. Change only the lines below.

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

Apply — this recreates `postgres` (a changed port mapping forces a recreate; expect a few seconds of
downtime on it). `timescaledb` is untouched because its line did not change:

```sh
cd /srv/postgres
docker compose up -d postgres     # postgres only: this must not start the stopped pgadmin
docker compose ps
```

## 4b. Phase 1 — close the market database's port to the internet (root)

The port stays published; what changes is who may reach it. Docker has a chain, `DOCKER-USER`, that
every forwarded connection passes through and that Docker itself never rewrites.

```sh
# Names first: the external interface and the database container's own address.
ip route get 1.1.1.1                                       # the external interface (e.g. "eth0")
docker inspect timescaledb_container -f '{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}'
```

Then, with the values filled in, refuse new connections to the database's container port that
arrive on the external interface. Connections from loopback and from Docker's own bridges are not
matched and keep working:

```sh
sudo iptables    -I DOCKER-USER -i <external interface> -p tcp --dport 5432 -d <container ip> -j DROP
sudo ip6tables   -I DOCKER-USER -i <external interface> -p tcp --dport 5432 -d <container ipv6> -j DROP 2>/dev/null
sudo iptables -S DOCKER-USER
```

Verify before leaving the window, from a machine outside the host and from the host itself:

```sh
# Outside: it must still fail. It failed before this rule too, because the provider firewall drops
# the port, so this check only shows that nothing was opened.
nc -zv -w 5 hub.msbit.cn 5437

# On the host: the site still reads its data.
curl -s -o /dev/null -w '%{http_code}\n' https://www.airrates.net/v1/health
docker exec timescaledb_container psql -U root -d vaultdeck -Atc \
  "SELECT count(*) FROM pg_stat_activity WHERE usename = 'airates_web';"    # 50, as before
```

Two limits of this step:

- **The rule is not kept across a reboot or a Docker restart by itself.** Add it to the host's saved
  rules (for example `iptables-persistent`'s `rules.v4`) in the same window, or it silently lapses.
- **It protects port `5437`.** The provider also maps a public port to this database: the Hyperdrive
  configuration `member-dashboard` names `hub.msbit.cn:29092` as its origin. **Confirmed 2026-12-13,
  07:58 UTC:** a login from a computer outside the host, as a role that exists only on the market
  database, succeeded through that address, and the server reported itself as the market database's
  container (`172.27.0.4:5432`). So `29092` is an internet-reachable route to the market database
  that the rule above does not touch, and a password is the only thing it asks for. Neither
  `5432` nor `5437` answered an outside probe on the same day, so this is the one open route. The
  mapping belongs to the hosting provider, so closing it is done in the provider's firewall: allow
  only Cloudflare's published Hyperdrive address ranges on `29092`, or close it once that
  configuration is moved onto the private origin. It is listed in §10.

## 5. Phase 1 — close Portainer (root)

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
# Ports 5432, 9443 and 9023 must now listen on 127.0.0.1 only — not 0.0.0.0 or [::].
ss -ltn | grep -E ':5432|:9443|:9023' | grep -v '127\.0\.0\.1' || echo "5432, 9443, 9023 are loopback-only"

# Port 5437 still shows 0.0.0.0 by design (§2, §4b). Its protection is the firewall rule:
sudo iptables -S DOCKER-USER | grep -- '--dport 5432'

# Containers healthy again.
docker ps --format '{{.Names}}\t{{.Status}}\t{{.Ports}}' | grep -E 'timescaledb|postgres_container|portainer'

# Clients still connect: the collector's freshness and the site.
#  - AirRates /insights (or /v1/health) returns 200.
#  - collector_runs gains a row within ten minutes.
docker exec timescaledb_container psql -U root -d vaultdeck -Atc \
  "SELECT count(*) FROM collector_runs WHERE started_at > now() - interval '10 minutes';"
```

If `5432`, `9443` or `9023` still listens on `0.0.0.0`, the wrong file was edited or the container was
not recreated — stop, do not continue to Phase 2.

## 7. Phase 2 — tighten `pg_hba` (second order, do after observation)

Phase 1 already closes the internet path, so this is defense-in-depth and can wait a few days. The
goal: replace the catch-all SCRAM rule with the one subnet that legitimately needs TCP access —
the `postgres_postgres` bridge (`172.27.0.0/16`).

**Pre-requisite:** re-run the `pg_stat_activity` query from §3 as the superuser several times over a
normal day and confirm every network `client_addr` falls inside `172.27.0.0/16`. The Hyperdrive
sessions and Grafana were measured at `172.27.0.1` and the collector at `172.27.0.5` and `172.27.0.2`,
all inside it. If another bridge appears (for example `172.17.x`), add that range too before
proceeding.

For each database (same content in both `PGDATA` dirs), replace the last line:

```diff
  local   all   all                       trust
  host    all   all   127.0.0.1/32        trust
  host    all   all   ::1/128             trust
  local   replication   all               trust
  host    replication   all   127.0.0.1/32 trust
  host    replication   all   ::1/128     trust
 -host all all all scram-sha-256
 +host all all 172.27.0.0/16 scram-sha-256
```

The file uses single spaces between fields (it is the image's default), so the command matches any
run of blanks rather than fixed columns, and the reload runs as the superuser (`pg_reload_conf` is
not granted to ordinary roles):

```sh
# postgres_container (PGDATA /data/postgres)
docker exec postgres_container sed -i -E 's/^host[[:space:]]+all[[:space:]]+all[[:space:]]+all[[:space:]]+scram-sha-256[[:space:]]*$/host all all 172.27.0.0\/16 scram-sha-256/' /data/postgres/pg_hba.conf
docker exec postgres_container grep -n '^host all all' /data/postgres/pg_hba.conf   # must show the new line
docker exec postgres_container psql -U root -c "SELECT pg_reload_conf();"

# timescaledb_container (PGDATA /data/postgrestimesc)
docker exec timescaledb_container sed -i -E 's/^host[[:space:]]+all[[:space:]]+all[[:space:]]+all[[:space:]]+scram-sha-256[[:space:]]*$/host all all 172.27.0.0\/16 scram-sha-256/' /data/postgrestimesc/pg_hba.conf
docker exec timescaledb_container grep -n '^host all all' /data/postgrestimesc/pg_hba.conf
docker exec timescaledb_container psql -U root -d vaultdeck -c "SELECT pg_reload_conf();"
```

Each `grep` must print one line ending in `172.27.0.0/16 scram-sha-256`. If it still prints `all
scram-sha-256`, the pattern did not match: stop, restore the backup of the file, and edit the line by
hand. Reloading a file that was not changed is harmless, but leaves the catch-all in place.

Verify a working password login still succeeds over the bridge (the collector's and Hyperdrive's
path) and that a socket session still connects:

```sh
docker exec timescaledb_container psql -U mmdata -d vaultdeck -Atc "SELECT 'socket ok';"
# then confirm a fresh collector run appears within 10 minutes (see §6), and that
# pg_stat_activity as the superuser still shows the 50 airates_web sessions.
```

## 8. Rollback

```sh
# Port mappings (restores 0.0.0.0 for the shared instance)
cd /srv/postgres
cp -p db_compose.yml.bak-<ts> db_compose.yml
docker compose up -d postgres

# The market database's firewall rule: the same specification as §4b, with -D in place of -I
sudo iptables  -D DOCKER-USER -i <external interface> -p tcp --dport 5432 -d <container ip> -j DROP
sudo ip6tables -D DOCKER-USER -i <external interface> -p tcp --dport 5432 -d <container ipv6> -j DROP 2>/dev/null
sudo iptables -S DOCKER-USER     # no --dport 5432 line remains

# pg_hba: put the `host all all all scram-sha-256` line back in each file, then pg_reload_conf() as root.
```

If a rollback step is uncertain, the one that always restores service is the saved
`db_compose.yml.bak-<ts>` file with `docker compose up -d`, followed by the same check from §6.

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
5. **The provider's `29092` mapping.** Confirmed 2026-12-13: `hub.msbit.cn:29092` is forwarded to
   the market database and was reachable from a computer outside the host (§4b). Two things close
   it, in this order: first point the Hyperdrive configuration `member-dashboard` at the same private
   origin the public site uses (`airrates-deck` reaches the database through a Workers VPC service),
   then allow only Cloudflare's Hyperdrive address ranges on `29092` in the provider's firewall, or
   close the mapping. Until then the database's password logins are its protection on that route.
6. **The Cloudflare Tunnel token.** `docker inspect airates-db-tunnel` shows the tunnel's token in the
   container's run command, readable by anyone who can run `docker inspect` on the host. Rotate it,
   and start the container from an environment variable or file instead of an argument.
