# Irzano Beauty · Storefront design system

The owner's 19 December 2026 kit governs public Astro pages. Keep the source ZIP in the parent references folder. Use 01 and 02 for composition, 03 for identity, 04–06 for account structure and 07 for the campaign photograph. Keep public styles independent of the admin workflow. See account-design-exceptions.md for account behavior.

## Identity and assets

The calla and negative-space profile, IRZANO and BEAUTY were isolated from 03 by luminance masking, with the two original shapes placed side by side on transparency. public/brand includes light and ink PNGs, emblem, favicon and app icon. Preserve proportions and clear space. The orchid WebPs are 960 and 1672 pixel exports from 07. Keep the entire bottle visible and adapt the crop at tablet and mobile sizes. No mockup is shipped as UI. Source and commercial rights remain with the supplier. The three flag SVGs are local geometry for Azerbaijan, Russia and the UK.

## Public UI

- Maintain all public tokens in src/styles/tokens.css. Use #10120c and #1a2114 for dark surfaces, #f8f3eb and #f1eae0 for light, #181a14 for ink. Reserve #d9c398 for dark backgrounds and use #786037 for gold text on light surfaces.
- Use the existing locally served Fontsource Cormorant Variable for editorial headings and navigation and Onest Variable for controls, prices and copy. Both include the necessary Azerbaijani, Cyrillic and AZN characters. Retain the Fontsource licenses.
- At 1672×941, inset the nav 3.7% from either side and 18px from the top. Aim for 54px height, hero copy at 58% across, one trust row and the ivory transition near 57.5% of the viewport. Follow with four equally spaced product cards and scrollable filters on compact screens. Preserve focus and localized paths.
- Use 7px buttons, 8px product images, 10px menus, 12px large image panels, 16px dialogs and navigation. Reserve circles for hearts, avatars and small icon controls. Use smoked glass only on elevated surfaces and maintain an opaque fallback.
- Keep motion brief, from 120ms for presses to 260ms for drawers. Keep product zoom to 1.025 on fine pointers. Honor reduced motion.

## Content and interaction

1. Preserve full product identity. Use contain by default. Only the four reviewed campaign photographs may use a centered or optically adjusted wide crop. Review the crop again if their media changes.
2. **Never a stand-in photo.** The vault holds 1,105 real media files in
   `04_Story_Highlights/` and `03_Products_Catalog/**/media/`. If a slot has no
   real image, leave the slot, do not fill it.
3. **No invented facts.** No price, stock flag, review, rating, customer count,
   delivery promise or statistic that is not in `website_catalog_master.json` or
   the vault. Unpriced reads "Qiyməti soruşun", never a guess or a crossed-out
   anchor price.
4. **No false scarcity.** "Bakıdadır" only where the vault's in-stock flag is set.
   No countdowns, no "son 2 ədəd", no fake urgency.
5. **Touch targets stay ≥ 44px.** Most traffic is phones arriving from Instagram.
6. **Every animation has a `prefers-reduced-motion: reduce` fallback** and the page
   must read with scripting off — the public catalogue is server-rendered.
7. **No medical claims.** Supplements and treatment products keep
    "həkim və ya əczaçı ilə məsləhətləşin".


## Pages

- Home leads with the boutique hero, selection, Baku availability, brands, ritual, order process and consultation. Keep the support and policy links.
- Catalog keeps the customs meter, live taxonomy, filter counts, aside and mobile dialog, search, sort and URL state.
- Product keeps the gallery, delivery, variants, stock, price or inquiry path, reviews and actual recommendations.
- Preserve server authorization, order and parcel routing. Test changes with e2e/boutique.mjs and e2e/smoke.mjs using a disposable local database.
