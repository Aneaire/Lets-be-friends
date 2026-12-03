# Convex Production Migration Status

Last updated: 2026-11-29

Status: **Staged (not yet live)**. The new production deployment is provisioned and seeded, and environment configs are updated, but web, admin, and mobile have **not** been redeployed yet because the app is currently in its testing phase. Live production traffic is still served by the old deployment.

## Deployment mapping

| Role | Account | Deployment | Cloud URL | Site URL | Region |
| --- | --- | --- | --- | --- | --- |
| Old (currently live) | `aneaire` (default) | `wry-avocet-549` | `https://wry-avocet-549.convex.cloud` | `https://wry-avocet-549.convex.site` | US |
| New (staged) | `lets-be-friends` (`letsbefriends896@gmail.com`) | `animated-lion-368` (`lets-be-friends:lets-be-friends:production`) | `https://animated-lion-368.ap-southeast-2.convex.cloud` | `https://animated-lion-368.ap-southeast-2.convex.site` | Asia Pacific (Sydney, `aws-ap-southeast-2`) |

## Completed (staged)

- [x] Upgraded `convex` to `^1.51.0` across `apps/web`, `apps/admin`, and `apps/mobile` for native per-directory account binding (`lets-be-friends` bound to `apps/web`; `aneaire` remains the default account elsewhere).
- [x] Created project `lets-be-friends` and default production deployment `animated-lion-368` in `aws-ap-southeast-2`.
- [x] Copied all 17 production environment variables from `wry-avocet-549` to `animated-lion-368` (including `PAYOUT_ACCOUNT_ENCRYPTION_KEY` verbatim), with `PAYMONGO_TRANSFER_CALLBACK_URL` updated to `animated-lion-368.ap-southeast-2.convex.site`.
- [x] Deployed Convex schema, indexes, functions, and `@convex-dev/geospatial` component to `animated-lion-368`.
- [x] Imported initial production snapshot on 2026-11-28 (2,062 documents across all tables + 29 `_storage` files from `~/backups/lets-be-friends/prod-migration.zip`).
- [x] Updated PayMongo webhook URL to `https://animated-lion-368.ap-southeast-2.convex.site/paymongo/webhook`.
- [x] Updated Vercel Production env vars (`VITE_CONVEX_URL`, `VITE_CONVEX_SITE_URL`) to `animated-lion-368` (recreated as Config visibility; **not yet redeployed**).
- [x] Updated `apps/mobile/eas.json` (`build.production.env.EXPO_PUBLIC_CONVEX_URL`) to `https://animated-lion-368.ap-southeast-2.convex.cloud` (**not yet rebuilt/released**).
- [x] Updated `scripts/backup-convex.sh` default `LBF_BACKUP_PROD_DEPLOYMENT` to `animated-lion-368`.

## Important notes while staged

- **Live traffic is still on `wry-avocet-549`:** Until Vercel (web/admin) is redeployed and a new mobile production build is shipped, active clients continue reading from and writing to `wry-avocet-549`.
- **PayMongo webhook split during testing:** Because the PayMongo webhook now points to `animated-lion-368` while live clients still write to `wry-avocet-549`, live PayMongo payment or transfer webhooks will hit `animated-lion-368` instead of `wry-avocet-549`. Keep this in mind if testing live PayMongo flows before full cutover.
- **Backups before cutover:** `scripts/backup-convex.sh` now defaults to `animated-lion-368`. To back up new writes on the still-live old deployment before cutover, run:
  ```bash
  CONVEX_ACCOUNT=aneaire LBF_BACKUP_PROD_DEPLOYMENT=wry-avocet-549 scripts/backup-convex.sh
  ```

## Final cutover checklist (when ready to go live on `animated-lion-368`)

1. [ ] Deploy any newer Convex backend changes to `animated-lion-368`.
2. [ ] Run a fresh snapshot sync from `wry-avocet-549` to `animated-lion-368` right before cutover so no writes created after 2026-11-28 are lost:
   ```bash
   CONVEX_ACCOUNT=aneaire pnpm --filter @lets-be-friends/web exec convex export \
     --deployment wry-avocet-549 \
     --include-file-storage \
     --path ~/backups/lets-be-friends/prod-cutover.zip
   chmod 600 ~/backups/lets-be-friends/prod-cutover.zip

   pnpm --filter @lets-be-friends/web exec convex import \
     --deployment animated-lion-368 \
     --replace-all \
     ~/backups/lets-be-friends/prod-cutover.zip
   ```
3. [ ] Redeploy **web** and **admin** on Vercel so the updated `VITE_CONVEX_URL` and `VITE_CONVEX_SITE_URL` take effect.
4. [ ] Build and release the updated **mobile** production build using `apps/mobile/eas.json`.
5. [ ] Verify traffic has moved: check `https://dashboard.convex.dev/d/animated-lion-368` for live requests and confirm `wry-avocet-549` is no longer receiving new writes.
6. [ ] Update the status at the top of this file from **Staged** to **Live**.
