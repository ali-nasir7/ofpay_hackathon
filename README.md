# OfflinePay MVP

Offline-first QR payment authorization with local merchant verification.
**The issuer and settlement are simulated. There is no real bank integration.**

```
offlinepay/
  client/   React 19 + Vite 6 + TypeScript + Tailwind 4 PWA (customer, merchant, back-office)
    src/lib/crypto.ts     WebCrypto ECDSA P-256, canonical JSON
    src/lib/verify.ts     offline merchant verification (no network)
    src/lib/db.ts         IndexedDB (keys, allowances, txs, receipts, sync queue)
  server/   Express + TypeScript + Prisma + PostgreSQL + Zod
    src/reconcile.ts      idempotent sync, re-verification, aggregate/double-spend detection
    prisma/schema.prisma  amounts are BIGINT paisa
    test/                 crypto-interop (no DB) + e2e (live API)
```

## Brand and docs

- [docs/BRAND.md](docs/BRAND.md): "The Relay" identity, logo concepts, colour, type, usage rules. Assets are in [brand/](brand) (SVG and PNG).
- [docs/FEATURES.md](docs/FEATURES.md): features, routes, store QR and what a no-scan flow can and can't do, device PIN.
- [docs/TESTING.md](docs/TESTING.md): test results. Screenshots are in [docs/screenshots/](docs/screenshots).

## Live deployment

| What | URL |
|---|---|
| App | https://ofpay-hackathon.vercel.app |
| Customer | https://ofpay-hackathon.vercel.app/c |
| Merchant | https://ofpay-hackathon.vercel.app/m |
| Back-office | https://ofpay-hackathon.vercel.app/admin |
| API docs | https://ofpay-hackathon.vercel.app/api/docs |

Hosted on Vercel (static client + Express API as a serverless function in `api/index.js`), with a Neon Postgres database connected through the Vercel marketplace.
Required env vars on Vercel: `DATABASE_URL` / `POSTGRES_PRISMA_URL` (set by Neon), `ISSUER_PRIVATE_JWK`, `SESSION_SECRET`, `ADMIN_PASSWORD` (back-office login).
Redeploy with `npx vercel deploy --prod` from the repo root. Migrations: `DATABASE_URL=<unpooled url> npx prisma migrate deploy` in `server/`.

**Android APK:** `cd client; npm run apk`, which builds against `VITE_API_BASE` in `client/.env.android` (currently the Vercel URL). The server address can also be changed in-app on the home screen.

## First-time setup (Windows PowerShell)

1. Set your PostgreSQL credentials in `server\.env`. A new database named `offlinepay` is created for this app, so existing databases are not touched:
   ```
   DATABASE_URL="postgresql://postgres:YOUR_PASSWORD@localhost:5432/offlinepay?schema=public"
   ```
2. Create the database schema and seed the demo data:
   ```powershell
   cd offlinepay\server
   npx prisma migrate dev --name init     # creates the DB + tables, then runs the seed
   npm run db:seed                        # (re)seed: Ali PKR 10,000 + Demo Restaurant
   ```

## Run (two terminals)

```powershell
# Terminal 1 — API on http://localhost:4000
cd offlinepay\server; npm run dev

# Terminal 2 — web app on http://localhost:5173
cd offlinepay\client; npm run dev
```

For phone camera scanning over your LAN, use `npm run dev:https` instead. It serves `https://<PC-IP>:5173` with a self-signed certificate, which you need to accept on the phone. Browsers only allow camera access on HTTPS or localhost.

| What | URL |
|---|---|
| App (role picker) | http://localhost:5173 |
| Customer | http://localhost:5173/c |
| Merchant | http://localhost:5173/m |
| Back-office reconciliation | http://localhost:5173/admin |
| Swagger / OpenAPI | http://localhost:4000/api/docs |

**Demo logins:** customer `ali` / `demo123` · merchant `restaurant` / `demo123`

## Tests

```powershell
cd offlinepay\server
npm test           # crypto interop + offline verifier, needs no DB
npm run test:e2e   # full flow against the running API (resets demo data)
```

## Demo checklist (one PC)

Open the customer view in a normal window and the merchant view in a second window. Both can stay logged in at the same time.

1. **Customer** logs in → balance PKR 10,000 → **Reserve allowance** PKR 2,000 → balance 8,000, offline remaining 2,000.
2. **Merchant** logs in (this caches the issuer public key) → **Receive payment** → **Generate QR** → **Copy request code**.
3. Click the **Online** pill in each window to switch to **Offline (simulated)**. You can also turn Wi-Fi off.
4. **Customer** → **Pay** → **Paste code** → amount 1,000 → **Sign & pay** → payment QR → **Copy payment code**.
5. **Merchant** → **Scan** → **Paste code** → you see **PAYMENT RECEIVED · PKR 1,000 · OFFLINE VERIFIED · SETTLEMENT PENDING**.
6. Customer home shows **Remaining PKR 1,000**. Pasting the same payment again is rejected as a duplicate.
7. Switch both windows back **Online**. They sync automatically, or you can press **Sync now**. Then check `/admin`: one transaction, **RECONCILED**, confirmed by both customer and merchant, merchant settled PKR 1,000 (simulated).
8. Press **Reset demo data** on `/admin` to start over.

With two phones, scan the QR codes with the camera instead of copying and pasting. The scanner also accepts an uploaded screenshot.

## Security model and honest limitations

- The device private key is a non-extractable WebCrypto key stored in IndexedDB. It never goes into a QR code and is never sent to the server.
- The issuer key is ECDSA P-256 and exists only on the server, in `server/keys/issuer.json` (git-ignored) or the `ISSUER_PRIVATE_JWK` env var. Merchants cache the issuer **public** key while online.
- Offline, the merchant checks: issuer signature, customer signature, key binding, merchant ID, allowance ID, expiry, allowance limit and local duplicates.
- On sync, the server verifies the signatures again, checks transaction IDs idempotently, flags conflicting records for the same ID as DISPUTED, and flags total spending above the allowance as DISPUTED.
- **This does not prevent double-spending globally while devices are offline.** A customer could present the same allowance to two different merchants. The loss is capped at the reserved allowance, and the server detects it at reconciliation.
- Unspent allowance is not returned to the wallet automatically. There is no release or expiry job yet.
