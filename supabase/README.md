# Supabase

Project ref: `khsashrpjnbiywhshlan` (region eu-west-1).

- `migrations/` — SQL applied in order (via the Management API: `POST /v1/projects/{ref}/database/query`).
- `seed_listings.sql` — the 160 stays migrated from the old site (plan `standard`, agency WhatsApp).
- Auth: email magic link. Allowed redirect URLs: www.issykkul.biz, issykkul-biz.aspnetall.workers.dev, localhost.
- Email: custom SMTP via Google Workspace (smtp.gmail.com:465, sender admin@issykkul.biz), Russian templates, 100 emails/hour. Sign-in = magic link + 8-digit code.
- Admins: emails in `public.admin_emails` (now info@issykkul.biz) get the admin role on first sign-in. info@ is also the contact for listings whose hosts have no email.
- Pages: `/login`, `/cabinet` (owner: my listings, edit, claim an existing listing, add new), `/admin` (approve claims, publish new listings, record a paid subscription).
- Owner edits (`listings`: contacts, `data.description`, `data.priceFrom`, `data.type`, `data.village`) are merged into the public pages at build time (`src/lib/listings.ts`); contacts also refresh live.

- `reviews` (0006): reviews written on the new site; pending → published by the admin.
- `transfer_requests` / `transfer_offers` (0007): transfer marketplace; only RPC functions touch them.

## Резервные копии (backups)
The free plan keeps no backups. GitHub Actions «DB backup» (`.github/workflows/db-backup.yml`) dumps the database every night (04:17 Bishkek) with `supabase db dump` (roles, schema, data), encrypts it with gpg (AES-256, secret `BACKUP_PASSPHRASE`) and stores it as a workflow artifact for 30 days. The repo is public: never store an unencrypted dump there. Storage files (photos, 34 MB in Dec 2026) are not in the dump; most site photos live in R2 anyway.

Restore (into a new or reset project):
```
gpg -d issykkul-db-YYYY-MM-DD.tar.gz.gpg | tar -xz        # asks for the passphrase
psql "$NEW_DB_URL" -f roles.sql
psql "$NEW_DB_URL" -f schema.sql
psql "$NEW_DB_URL" -c "SET session_replication_role = replica" -f data.sql
```
Then re-add the Vault secrets (Telegram token, `notify_webhook_url`) and pg_cron jobs if the project is new, and run `select public.tg_set_webhook();`.
