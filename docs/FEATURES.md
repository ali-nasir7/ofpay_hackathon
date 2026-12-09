# OfflinePay feature documentation

Status labels match the landing page: **Live** works in this deployment, **Partial** is partly implemented, and **Roadmap** is designed but not built.

## Payment flow (Live)

1. **Reserve (online).** The customer reserves an offline allowance. The issuer moves the amount out of the available balance and signs an allowance (ECDSA P-256) that is bound to the customer's device public key, with a limit and an expiry.
2. **Request.** The merchant shows a QR code. This is either the permanent **store QR** or a one-off **amount request**.
3. **Authorize (offline).** The customer scans the QR, confirms the amount, unlocks with their **device PIN**, and the device signs the transaction with its non-extractable key.
4. **Verify (offline).** The merchant scans the customer's payment QR and checks everything locally: issuer signature, customer signature, key binding, merchant identity, expiry, allowance limit and duplicates. No network is needed.
5. **Hold.** Whichever side reconnects first uploads its copy. A customer upload creates a hold (`SYNC_PENDING`). Funds are not settled yet.
6. **Settle.** The merchant's receipt upload settles the payment (`RECONCILED`). Conflicts and overspending are flagged `DISPUTED`.
7. **Release.** If no merchant receipt ever arrives, the customer can release the hold after the payment expires plus 2 minutes (`VOIDED`).

The issuer and settlement are **simulated**. There is no real bank integration.

## Static merchant store QR (Live)

`/m/receive` opens on a **Store QR** tab. This is a permanent QR code that the merchant can print and leave at the counter. Its payload is:

```json
{ "t": "OPR", "v": 1, "merchantId": "…", "merchantName": "…", "currency": "PKR", "static": true }
```

It has no amount, request ID or expiry. The customer enters the amount on their own device. The **Request amount** tab still generates a one-off, expiring QR with a fixed amount for merchants who prefer that.

### What a "no-scan" flow can and cannot do

The goal was to let the merchant avoid scanning anything. Here is what is honestly possible with QR codes and no NFC, Bluetooth or audio:

- **What it can do.** The customer scans the printed store QR with no action from the merchant. The customer's device signs a payment that is fully valid and verifiable, and it reaches the merchant through the backend as soon as either side is online.
- **What it can't do.** A QR code moves data in one direction per scan, from the screen to the camera. A printed QR cannot receive anything. So when **both** devices are offline, the only way for the merchant to get the signed proof is to **scan the customer's payment QR**. Without that scan, the merchant has no proof at the counter and must trust the customer's screen, which is the exact risk this product removes.
- **Result.** The store QR removes the merchant's first step (generating a request). The merchant's single scan of the customer's payment QR stays, and that is what allows verified offline acceptance. The app explains this in an info panel on the Store QR tab.

## Device payment PIN (Live)

- A 4-digit PIN is set on first payment and asked for before every signature.
- It is stored as PBKDF2-SHA256 (150,000 iterations, random salt) in IndexedDB. The PIN itself is never stored or sent anywhere.
- Five wrong attempts cause a 60-second lockout. The screen shows the attempts left.
- The PIN can be changed in **Account** (verify the old PIN, then set a new one). Logging in again with the account password clears the PIN.
- **Limitation:** this is a local device gate that stops casual use of an unlocked phone. It does not replace server-side authentication. Biometric unlock is **not** available in this web build; the Account screen says so.

## Customer app (`/c`)

| Route | Purpose |
|---|---|
| `/c` | Dashboard: available balance, total funds, reserved for offline, offline limit left, pending sync, recent activity |
| `/c/allowance` | Reserve an offline allowance |
| `/c/scan` | Scan a merchant QR (camera, uploaded image or pasted code) |
| `/c/confirm` | Review the amount and merchant, then **Sign & pay** with the PIN. Static QRs show a "Store QR" badge |
| `/c/pay/:txId` | Payment QR for the merchant, with status |
| `/c/proof/:txId` | TrustLens proof: every check behind the payment |
| `/c/history` | Transaction history |
| `/c/sync` | Sync queue and manual sync |
| `/c/settings` | **New.** Profile, device key status, PIN status and change, connection, server setting, log out |

## Merchant app (`/m`)

| Route | Purpose |
|---|---|
| `/m` | Dashboard with stats and a **Your store QR** card |
| `/m/receive` | **Redesigned.** Store QR (printable) and Request amount tabs |
| `/m/scan` | Scan the customer's payment QR and verify it offline |
| `/m/receipt/:txId` | Receipt: OFFLINE VERIFIED · SETTLEMENT PENDING, then settled |
| `/m/proof/:txId` | TrustLens proof |
| `/m/history`, `/m/sync` | History and sync |
| `/m/settings` | **New.** Profile, issuer key cache, pending receipts, notifications, connection |

## Back-office (`/admin`)

- Token-based admin login (8-hour session, rate-limited). The password comes from the `ADMIN_PASSWORD` env var.
- Reconciliation dashboard, per-transaction proof (`/admin/proof/:txId`), and a demo reset. The reset is for **local** use; do not run it against production data.

## Landing page (`/`)

Sections: navigation (with mobile menu), hero with the animated relay visual, an **interactive 7-step payment demo**, the problem, how it works, technology, security (with honest limits), institutions (banks, EMIs, wallets, PSPs, merchants), product architecture with Live/Partial/Roadmap labels, demo access, about, final call to action and footer.

## States and accessibility

- Loading skeletons, empty states, and error alerts on all data views.
- Keypad keys have aria labels, the PIN pad works with a physical keyboard, and QR codes have alt text.
- `prefers-reduced-motion` is respected across the app.
- Responsive from 360 px upward. Mobile pages are checked for horizontal overflow in the UI test.

## Not in scope

- NFC, Bluetooth and ultrasonic transfer are not used, by design.
- No Roadmap item is presented as live. Roadmap and partial items, matching the landing page: adaptive risk scoring and velocity rules (basic limits are live), hardware-backed keys and secure elements, packaged customer and merchant SDKs (live today as the app modules), a multi-tenant partner dashboard (single-tenant console is live), and real issuer and core-banking connectors.
