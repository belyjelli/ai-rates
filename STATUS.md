# AirRates status — 2026-12-13

This is the durable handoff. The detailed incident report is
[`reports/postgres-cvd-incident-20261213.md`](reports/postgres-cvd-incident-20261213.md); the off-site
backup plan is [`reports/offsite-backup-20261213.md`](reports/offsite-backup-20261213.md).

## 2026-12-13 close-out

All four release PRs merged and the deployables are live:

- AirRates live at commit `9cb23db`; `/insights` 200, `POST /v1/probe/run` 401, `/v1/health` 200.
- Member Worker `7269a34e` and strategy Worker `08e09476` deployed with the split bindings.
- Collector at `9c6f2a0`; `bybit:walls` fresh with 3 markets; migrations applied through 065.
- December lab: E004 KILL, E005 FAIL, **E006 PAPER at cooldown 72/168** (member PR #2 merged).

The release branches and PRs:

- AirRates: <https://github.com/belyjelli/ai-rates/pull/1> (merged)
- Member: <https://github.com/airrates/airrates-member/pull/1> (merged)
- Profitmining publisher: <https://github.com/airrates/profitmining/pull/1> (merged)
- Collector walls/merge: <https://github.com/airrates/workerpro/pull/1> (merged)
- Probe auth / API parity: <https://github.com/belyjelli/ai-rates/pull/2> (merged and deployed)
- December lab: <https://github.com/airrates/airrates-member/pull/2> (merged)

The tracked Wrangler configs carry the live split bindings:

- AirRates: `HYPERDRIVE` = market DB, `MEMBERSHIP_HYPERDRIVE` = membership DB.
- Member: `HYPERDRIVE` = membership DB, `MARKET_HYPERDRIVE` = market DB.
- Strategies: `HYPERDRIVE` = membership DB, `MARKET_HYPERDRIVE` = market DB.

A deploy from `main` now uses the split. Checkout and sweeps remain disabled (`CHECKOUT_ENABLED=0`,
`SWEEPS_ENABLED=0`).

## P0 closed

- **CVD crash loop fixed.** TimescaleDB job 1015 (`cvd_refresh_cache`) was segfaulting every five
  minutes on corrupt `taker_flow` pages. The Dec 3–10 page was repaired with `pg_surgery`; the
  Oct 29–Nov 5 and Nov 19–26 weeks were rebuilt from their valid blocks and re-attached (13,215,939
  and 13,345,195 rows). `pg_amcheck` is clean, the CAGG ranges were refreshed, and the 21:21 UTC job
  run succeeded.
- **Plaintext secrets removed.** The three `access.md`/`crediential.txt` files are in the macOS
  Keychain. 13 token-bearing Git URL rewrites were removed; all five repos authenticate through
  `gh`. The pre-cleanup `.gitconfig` backup is in the Keychain.
- **Backups verified and automated.** A fresh membership backup restored as 12 members, 11 wallets,
  both snapshot schemas. `net.profitlock.membership-backup` runs daily at 03:30 and restores on
  Sundays, independent of Codex.

## P0 open (owner/external)

1. **Off-box backup.** R2 is not enabled on the Cloudflare account. Need R2 enabled, a private
   bucket, and a separate home for the encryption key (password manager).
2. **Payment signer.** `payment-service/signer-policy` is still fail-closed. Need a separate
   Turnkey/KMS payment identity, enforced chain/token/treasury/limits, independent review, and the
   controlled ~79 USDT mainnet rehearsal.
3. **Host exposure.** `postgres_container` is on `0.0.0.0:5432`, `timescaledb_container` on
   `0.0.0.0:5437`, and Portainer on `0.0.0.0:9443`/`:9023`. External TCP tests timed out, but the
   server logs show internet startup packets. Verify the provider firewall; rebind or restrict in a
   maintenance window. `pg_hba` uses SCRAM externally with SSL off.
4. **Data checksums/hardware.** `data_checksums=off`; the corruption is consistent with the host's
   memory-fault history. Plan `pg_checksums` and physical memtest/DIMM checks.
5. **Revoke the removed GitHub tokens** if they were not already rotated.
6. **Connection headroom.** `airates_web` held 50 of its 60 allowed sessions, mostly idle. Review the
   Hyperdrive origin pool.

## P1 open

- Publish a real settled-insights snapshot. The scheduler code is merged, but the live HKLab timer
  still defers because `SETTLED_MONITOR_DIR/load.json` is empty and the scoped token is not set.
  Create a Cloudflare API token with **Account Analytics Read**, add
  `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` (mode 0600) to
  `~/.config/profitmining/scheduler.env`, deploy the updated scheduler to the live release
  directory, and verify a row in `settled_insights.public_snapshot`.
- E006: PAPER at cooldown 72/168. It needs a forward paper record and the Auditor's KEEP before any
  listing; the router/production shelf is unchanged. E004 is KILL and E005 is FAIL.
- Carry engine W1/W2: `carrysafety.Gate()`/`Watch()` still have no callers; member fee settings and
  console trading are not built.
- Public site: ToS entity/governing law, API/MCP coverage, retention decisions, session purge. The
  probe auth and cross-FX API parity are now done.
- Vault LP: the repository still has no commits and the pool shows an honest empty state.

## Commands

```sh
# DB health and the CVD job
ssh -i ~/.ssh/id_rsa_hklab_20261211 -p 26341 eflash31@hub.msbit.cn \
  'docker exec -i timescaledb_container psql -U mmdata -d vaultdeck -Atc
   "select job_id, scheduled from timescaledb_information.jobs where job_id=1015;"'

# Membership backup and restore check
cd profitlock-member
python3 payment-service/scripts/backup-membership.py --source staged
python3 payment-service/scripts/verify-membership-backup.py --source staged

# Local checks (Node v25 is required for tsc/biome)
cd ai-rates
PATH=/Users/hesdx/.nvm/versions/node/v25.8.2/bin:$PATH bun run typecheck
PATH=/Users/hesdx/.nvm/versions/node/v25.8.2/bin:$PATH bun run lint
bun test
```

The Keychain items are `profitlock/ai-rates/plans-access`, `profitlock/member/plans-access`,
`profitlock/worker/credential`, `profitlock/git/gitconfig-backup-20261213`. Retrieve them with
`keyring`; the `security` CLI truncates long values at 128 characters.
