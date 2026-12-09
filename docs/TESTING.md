# Testing report

All destructive suites (anything that resets demo data) ran **only against the local PostgreSQL database**. Production was checked with read-only requests and logins, with no reset.

## Results

| Suite | Command | Result |
|---|---|---|
| Crypto interop and offline verifier | `cd server; npm test` | All checks pass |
| End-to-end API flow (local, resets demo data) | `cd server; npm run test:e2e` | **53 / 53 PASS** |
| TrustLens proof suite (local) | TrustLens test script | **52 / 52 PASS** |
| Browser UI walkthrough (Playwright, local) | walkthrough script | **45 / 45 PASS**, stable across repeated runs |
| Client production build | `cd client; npm run build` | Success (PWA precache: 42 entries) |
| Server type-check | `cd server; npx tsc -p .` | Success |

## What the UI walkthrough covers

- The landing page renders every section: hero, interactive demo, problem, how it works, technology, security, institutions, product architecture and final CTA. The demo stepper advances.
- Customer login, then reserve an allowance.
- The merchant's **Store QR** shows by default. Then the **Request amount** tab and **Generate QR**.
- The customer pays the amount request: **create PIN → confirm PIN → sign**.
- The merchant verifies offline, the receipt appears, then sync settles it (TrustLens shows customer synced).
- A second payment through the **static store QR**: the wrong PIN `9999` is rejected with "attempts left", then the correct PIN signs.
- Hold release after expiry (`VOIDED`).
- Customer and merchant **Account** pages.
- Admin login, reconciliation and proof pages.
- Mobile viewport (390 px): customer home, merchant home, merchant store QR and landing, with no horizontal overflow.

## Bug found and fixed during testing

**The PIN pad signed a payment twice.** The keypad scheduled `submit()` inside a React state updater. React StrictMode runs updaters twice in development, so the payment was signed twice and the allowance was used up. This caused occasional failures in the UI walkthrough. Fix in [client/src/components/PinPad.tsx](../client/src/components/PinPad.tsx): side effects moved out of the updater, plus a `submitting` ref guard. A second `signing` guard was added in `CustomerConfirm`. After the fix, repeated walkthrough runs all passed.

## Screenshots

[docs/screenshots/](screenshots) has 20 captures from the local walkthrough:
- Landing: hero, demo, architecture, technology, institutions, product.
- Login.
- Customer dashboard, PIN creation, account and released hold.
- Merchant store QR and receipt.
- Admin and admin proof.
- Mobile views.

## Not tested

- Real camera scanning between two physical phones. Scanning was tested with uploaded and pasted QR payloads; camera scanning worked in earlier sessions.
- The Android APK. It was not rebuilt for this redesign, and its Capacitor icons still use the previous brand.
- Screen-reader testing beyond aria labels and semantic structure.
