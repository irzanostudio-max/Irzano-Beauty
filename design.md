# Irzano Beauty Studio — locked design system

This file is the storefront's design system of record. Hallmark (and any other
design skill) reads it at pre-flight and **must not** deal a theme, swap a palette
or change a typeface over it. Irzano is a real brand: theme it from this file,
never from memory.

Scope: `storefront/` (Astro 7 hybrid SSR, plain CSS in `@layer base`, zero React,
zero Tailwind, zero component framework). Tokens live in
`src/styles/tokens.css` `:root`. Never introduce a second token source.

---

## 1. Identity

- **Idea:** "Avropada alırıq, Bakıya gətiririk." (bought in Europe, brought to Baku).
- **Genre:** `editorial`. Not atmospheric, not playful, not modern-minimal.
- **Tone:** luxury, calm, ingredient-literate adviser. No hype, no urgency, no selling pressure.
- **Register:** Azerbaijani first, Russian second, English third. Every face must carry
  `Ə ə Ğ ğ İ ı Ö ö Ş ş Ü ü ₼` and full Cyrillic.

## 2. Tokens (authoritative — copy, never redefine)

Colour, from `tokens.css`:

| Token | Value | Use |
|---|---|---|
| `--bg` | `#f8f6f1` | page, warm porcelain |
| `--surface` | `#f2efe8` | cards, image beds, inset panels |
| `--ground` | `#eae5db` | pressed / hover on surface |
| `--ink` | `#1e201c` | body text |
| `--muted` | `#625b50` | secondary text, meta |
| `--accent` | `#2b3821` | primary action, deep olive |
| `--deep` | `#18200d` | action hover sweep |
| `--field-1` | `#232d1a` | footer field |
| `--gold` | `#9a804f` | restraint only: confirmation edge, rare accent |
| `--danger` | `#8c2d19` | errors, customs limit overrun |

### Typography

`Onest Variable` (paired with metric-compatible `Carlito` / `Calibri` fallback) is the typeface for storefront and admin. Both font tokens use the same humanist sans stack. Preload Latin and the locale's needed Latin Extended or Cyrillic subset. Use calm, sharp weight-`400` display headings and upright text throughout.

| Use | Weight | Tracking | Line height |
|---|---:|---:|---:|
| Hero | 400 | −0.030em | 1.06 |
| Section headings | 400 | −0.024em | 1.12 |
| Product and card headings | 400–500 | −0.015em | 1.20 |
| Body and controls | 400, labels and buttons 500 | −0.005em | 1.55 |

Scale is fluid and already tuned per step with its own tracking
(`--step-*` / `--track-*`). Do not add a size outside that ladder.

Space: `--margin`, `--gutter`, `--section`, `--header-h`.
Motion: `--ease-out`, `--ease-soft`, `--dur-press|ui|move|enter`, `--stagger`.

## 3. House rules (these beat any skill's defaults)

1. **Square corners.** `border-radius: 0` everywhere. No pills, no rounded cards.
2. **No gradients, no shadows as decoration.** Shadow only for things that float
   above the page: dialogs, drawers, the search drop, the mobile menu panel, and toast notifications.
3. **No emoji in the interface.** Not in badges, not in nav, not in buttons.
4. **Product photography carries the page.** Images sit on `--surface` with
   `object-fit: contain` and padding — packshots are never cropped.
5. **Never a stand-in photo.** The vault holds 1,105 real media files in
   `04_Story_Highlights/` and `03_Products_Catalog/**/media/`. If a slot has no
   real image, leave the slot, do not fill it.
6. **No invented facts.** No price, stock flag, review, rating, customer count,
   delivery promise or statistic that is not in `website_catalog_master.json` or
   the vault. Unpriced reads "Qiyməti soruşun", never a guess or a crossed-out
   anchor price.
7. **No false scarcity.** "Bakıdadır" only where the vault's in-stock flag is set.
   No countdowns, no "son 2 ədəd", no fake urgency.
8. **Touch targets stay ≥ 44px.** Most traffic is phones arriving from Instagram.
9. **Every animation has a `prefers-reduced-motion: reduce` fallback** and the page
   must read with scripting off — the public catalogue is static-rendered.
10. **No medical claims.** Supplements and treatment products keep
    "həkim və ya əczaçı ilə məsləhətləşin".

## 4. Current page shapes (preserve unless asked)

- **Header:** sticky Obsidian-Emerald (`#0f1610`), stacked `IRZANO / BEAUTY` monogram, 5 centered nav links in `1180px` shell, hides on scroll down (`is-away`), `view-transition-name: site-header`.
- **Home:** full-bleed Nero Marquina stone hero, monochrome luxury house marquee, bento Ritual Atelier (`01/02/03`) + expandable Obsidian concierge drawer, 4-column studio product gallery, Bakersfield/Baku compact hub.
- **Catalog:** compact Obsidian masthead with live 300 USD Smart Customs duty headroom meter, 1-row category quick ribbon, integrated 1-row search/sort toolbar, semantic `<aside>` accordion filters + dynamic cross-facet counts (mobile bottom-sheet `<dialog>`), 3/2-column studio-curated grid, fuzzy typo recovery.
- **Product:** gallery with thumbnails + view transition on the hero image, brand /
  name / variant / price, delivery and cargo line, quantity, basket, WhatsApp
  fallback, accordions (Haqqında, aktiv maddələr, istifadə, diqqət, çatdırılma),
  brand lineup below.
- **Footer:** olive field, invite, links, oversized wordmark.

## 5. What a design skill may change

Composition, rhythm, hierarchy, section order, new section shapes, editorial
treatments, photography crops within rule 4, and copy within the voice. It may
**not** change the palette, the single typeface, the square-corner rule, the
token source, or any fact.

## 6. Verbs

- `/hallmark audit storefront/src/pages/...` — report only, no edits. Safe default.
- `/hallmark redesign <path>` — only when the user asks for that page by name.
- Never run a plain Hallmark build against an existing Irzano page: it would
  deal a theme over this system.
