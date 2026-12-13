# Off-site membership backup — current state and procedure

## What works now

- The production dedicated membership database is `profitlock-members-postgres`
  (`profitlock_members`), historically called `staged` in the scripts.
- `payment-service/scripts/backup-membership.py --source staged` creates an AES-256-GCM archive in
  `~/.local/backups/profitlock-members/` and a 32-byte key in
  `~/.config/profitlock-members/backup-keys/`.
- `verify-membership-backup.py --source staged` restores the latest archive into an isolated
  PostgreSQL container and checks member/wallet/snapshot counts.
- A launchd job (`net.profitlock.membership-backup`) runs the backup daily at 03:30 local time and
  runs the restore check on Sundays. It is independent of Codex.
- A fresh backup was created and verified on 2026-12-13:
  `staged-20261212T211226Z-9ddd2d07.pgdump.aesgcm` → 12 members, 11 wallets, both snapshot tables.

## What is still missing

The archive and its key are on the same Mac. Cloudflare R2 is **not enabled** on the account
(`wrangler r2 bucket list` returns code 10042), so there is no off-box destination yet.

To finish the off-box path:

1. Enable R2 in the Cloudflare dashboard and create a private bucket, e.g. `profitlock-backups`.
2. Create an R2 API token with object read/write for that bucket only.
3. Decide where the **encryption key** lives off-box. Do not upload the key to the same bucket as the
   ciphertext. Put it in the owner's password manager (1Password/Bitwarden) or a separate provider.
4. Upload only the `.pgdump.aesgcm` archive. Suggested retention: 7 daily + 8 weekly.
5. Restore from the off-box copy once a month, not just from the local Mac.

Suggested upload command once R2 exists:

```sh
latest=$(ls -t ~/.local/backups/profitlock-members/*.pgdump.aesgcm | head -1)
wrangler r2 object put "profitlock-backups/membership/$(basename "$latest")" --file "$latest" --remote
```

Verify with:

```sh
wrangler r2 object get "profitlock-backups/membership/$(basename "$latest")" --file /tmp/restore.aesgcm
shasum -a 256 "$latest" /tmp/restore.aesgcm
```

The key must already be in the password manager. Never put a key, database URL, RPC URL or Telegram
token in this repository or in an upload bucket next to the ciphertext.
