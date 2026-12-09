# OfflinePay brand guidelines

## Positioning

**Payments shouldn't stop when the internet does.**

OfflinePay is offline payment infrastructure for banks, EMIs, wallets, PSPs and merchants. A customer reserves an allowance from the issuer while online, then authorizes payments with a device-bound signature that a merchant can verify with no network. Settlement is deferred and reconciled once either side reconnects.

The voice is calm, precise and honest. We say what is live, what is partial and what is on the roadmap. We never present deferred settlement as instant bank settlement.

## Logo concepts explored

| # | Concept | Idea | Verdict |
|---|---|---|---|
| 1 | **Broken Signal** | Wi-Fi arcs with a gap, plus a check mark | Rejected. It reads as "no internet", which puts the problem at the centre of the brand. Wi-Fi glyphs are also generic and look like a system icon. |
| 2 | **Offline Shield** | A shield made of QR modules | Rejected. Shields are overused in fintech and security. At 16 px the QR modules turn to noise, and the mark says "security product" rather than "payments". |
| 3 | **The Relay** (chosen) | Two open arcs passing a diamond token between them | Chosen. It is simple and unique, survives at favicon size, and tells the product story directly. |

## The Relay: story

Two arcs face each other across a gap, and a token sits in the middle.

- **The two arcs** are the two parties: the customer device and the merchant device. Neither is a closed circle, because neither needs the network to complete the exchange.
- **The gaps** are the missing connection. The mark acknowledges that the network is absent and treats it as normal.
- **The diamond token** is the signed payment: a self-contained value that moves from one hand to the other and carries its own proof.
- **The trail dots** in the animated version are the deferred settlement that follows once a connection returns.

Together the shapes form a circle that is complete in meaning but open in form. It is a loop that still closes without a line.

## Geometry

- 48 × 48 unit grid. Circle radius 17, centred at (24, 24). Stroke 5.5 with round caps.
- Each arc spans 140°, with 40° gaps centred at 45° and 225°.
  - Arc A: `M39.41 16.82 A17 17 0 0 1 16.82 39.41`
  - Arc B: `M8.59 31.18 A17 17 0 0 1 31.18 8.59`
- Token: a square of side ≈ 9.2 rotated 45°: `M24 17.5 L30.5 24 L24 30.5 L17.5 24 Z`
- Source of truth in code: [client/src/components/brand.tsx](../client/src/components/brand.tsx).

## Colour

| Token | Hex | Use |
|---|---|---|
| Ink | `#04070e` | Page background |
| Midnight navy | `#0a1122` | Surfaces, app-icon background |
| Paper | `#f4f7fb` | Arcs on dark, primary text |
| **Relay Lime** | `#c6f432` | Token, primary actions, "Pay" in the wordmark |
| Signal Cyan | `#38d6f0` | Secondary accent, network/data states only |
| Slate | `#8b97ad` | Secondary text |

Rules:
- Relay Lime is the brand signature. Use it for one primary action per view and for the token. Never use it for large background fills.
- Status colours (success, warning, danger) are separate from the brand colours. Lime never means "success".
- Text contrast is at least 4.5:1 on Ink and Midnight.

## Typography

- **Display:** Inter Tight (variable), tracking −0.025em, for headings and the wordmark.
- **Body/UI:** Inter.
- **Mono:** JetBrains Mono, for codes, IDs, hashes, amounts in technical contexts and kicker labels.
- The wordmark is "Offline" in Paper (or Ink on light) and "Pay" in Relay Lime, set in Inter Tight semibold.

## Clear space and minimum size

- Clear space around the mark equals the token width (≈ 20% of the mark's height) on every side.
- Minimum size: symbol 16 px (favicon), horizontal logo 96 px wide on screen and 25 mm in print.
- Below 24 px, use the static mark. Never use the animated mark below 32 px.

## Do

- Use the dark-background logo on Ink or Midnight, and the light version on white or Paper.
- Use the mono versions on photos, single-colour print or embossing.
- Keep the token lime whenever colour is available.

## Don't

- Close the gaps, rotate the mark, or change the arc angles.
- Replace the diamond with a coin, check mark or currency symbol.
- Add Wi-Fi, Bluetooth or NFC glyphs to the mark. The product doesn't use those radios.
- Put the full-colour logo on lime or cyan backgrounds.
- Add gradients, outlines or drop shadows to the mark.
- Stretch the wordmark or set it in another typeface.

## Assets

All in [brand/](../brand). The SVGs are the masters; the wordmark and logo SVGs embed Inter Tight, so they render correctly without the font installed.

| File | Use |
|---|---|
| `symbol-dark-bg.svg`, `symbol-light-bg.svg` | Symbol in colour |
| `symbol-mono-white.svg`, `symbol-mono-black.svg` | Single-colour symbol |
| `logo-horizontal-{dark-bg,light-bg,mono-white,mono-black}.svg` | Primary horizontal lockup |
| `wordmark-{dark-bg,light-bg}.svg` | Wordmark only |
| `app-icon.svg`, `app-icon-maskable.svg` | App icon (iOS/Android/PWA) |
| `favicon.svg` | Browser favicon |
| `png/` | PNG exports: app icon at 1024/512/192/180/64/32, maskable 512, symbols at 512, logos and wordmarks at 1200 px, previews, and `og-image-1200x630.png` |

Web copies used by the app are in [client/public/](../client/public): `favicon.svg`, `favicon-32.png`, `icon.svg`, `apple-touch-icon.png`, `pwa-192.png`, `pwa-512.png`, `pwa-maskable-512.png` and `og-image.png`.

## Motion

- Motion supports meaning: the token travels, rings expand, and steps advance. Nothing moves only for decoration.
- Durations: 150–250 ms for UI and 0.6–1.2 s for storytelling visuals, with ease-out curves.
- Everything respects `prefers-reduced-motion` through framer-motion's `MotionConfig reducedMotion="user"`. Autoplaying demos pause and show static states.
