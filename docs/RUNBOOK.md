# Runbook

## One-time OCI setup (me-riyadh-1)
1. VM: Ubuntu or Oracle Linux, 2 OCPU / 8 GB is plenty. Install Docker + compose plugin. `mkdir -p /opt/readiness-hub`.
2. Network: security list allows inbound 22 (your IP only), 80, 443. Nothing else. Postgres is not published.
3. Object Storage: create buckets `rh-evidence` and `rh-backups` (private). Create a Customer Secret Key for a dedicated user limited to those buckets; use it as `S3_ACCESS_KEY_ID/SECRET`. Endpoint: `https://<namespace>.compat.objectstorage.me-riyadh-1.oraclecloud.com`. Add a lifecycle rule on `rh-backups` (for example delete after 90 days) and enable versioning on `rh-evidence`.
4. Email: OCI Email Delivery (confirm it is offered in your region; otherwise use any SMTP provider). Verify the sender domain (SPF, DKIM) and set `SMTP_*`. Test with a real OTP before go-live.
5. DNS: A record for `APP_DOMAIN` to the VM public IP. Caddy obtains the certificate automatically.
6. `/opt/readiness-hub/.env`: copy `.env.example`, set `EMAIL_DRIVER=smtp`, `STORAGE_DRIVER=s3`, strong random `SESSION_PEPPER`, `OTP_PEPPER`, `POSTGRES_PASSWORD`, `BOOTSTRAP_ADMIN_EMAIL`. `chmod 600`.
7. GitHub secrets: `OCI_SSH_KEY` (private key for user `opc`), `OCI_HOST`. Run the Deploy workflow, then once on the VM: `docker compose -f docker-compose.prod.yml run --rm worker pnpm seed` (loads KSIA L3 V2 and the first admin).

## Daily operation
- Deploy: Actions, "Deploy", Run workflow (or push a `v*` tag). It builds, pushes, migrates, restarts.
- Logs: `docker compose -f docker-compose.prod.yml logs -f app worker`.
- Worker schedule (Riyadh time): 00:30 readiness snapshots, 02:00 DB dump to `rh-backups`, 07:30 digest email.

## Locked out of every admin account
`docker compose -f docker-compose.prod.yml run --rm worker pnpm admin:create you@company.com "Your Name"` then sign in with the email code. Reactivate a deactivated admin from Admins in the UI once you are in.

## Rollback
`cat /opt/readiness-hub/.deploy-prev` shows the previous tag. `export GITHUB_REPOSITORY=<org/repo lowercase> IMAGE_TAG=<prev>; docker compose -f docker-compose.prod.yml up -d`. Migrations are additive; if a migration must be undone, restore the DB (below).

## Restore drill (do this once a quarter, on a scratch VM or locally)
1. Download the latest `db/YYYY-MM-DD.dump` from `rh-backups`.
2. `createdb rh_restore && pg_restore --no-owner -d rh_restore YYYY-MM-DD.dump`
3. Start the app against `rh_restore`, sign in, open a client, download one evidence file. Record the date and result in `docs/DECISIONS.md`.
Evidence files live in the `rh-evidence` bucket (versioned); the DB only holds metadata, so restore both.

## Secret rotation
- Peppers: changing `SESSION_PEPPER` signs everyone out; changing `OTP_PEPPER` invalidates pending codes. Both are safe, do it off-hours.
- S3 key: create a second Customer Secret Key, update `.env`, `docker compose up -d`, delete the old key.
- SMTP password: update `.env`, restart.

## Known gaps
- CSP allows `'unsafe-inline'` scripts because Next injects inline bootstrap scripts; tighten with nonces later.
- Backups are logical dumps once a day (RPO up to 24 h).
- Single VM, no HA. Acceptable for an internal tool; the restore drill is the safety net.


## December 2026 additions
- Migrations 0002–0004 add app settings, vendors and plans, quality gates, baselines and AI reviews. Run `pnpm db:migrate` after deploying.
- Add `SETTINGS_KEY` (32+ random characters) to `.env`. It encrypts the AI API key stored in the database. Changing it means re-entering the key.
- AI: Admins → AI settings. Region `me-riyadh-1`, the model or dedicated endpoint ID, the API key, then "Test connection". Disable cross-region routing in the OCI tenancy so evidence stays in the Kingdom.
- Vendors: Admins → Vendors. Each engagement's Plan tab picks vendors and locks the baseline.
