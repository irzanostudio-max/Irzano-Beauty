# Irzano Beauty Studio: build notes

## Reading of the brief
Luxury editorial storefront for Irzano Beauty Studio (Baku). Customers browse 176 real products from the vault
and send their basket as one WhatsApp message. AZ (default), RU, EN. The user disliked the previous site's look.

## Inventory (things only this client has)
1. Products are bought in stores in Denmark, Germany and Norway and brought to Baku.
2. Supplier account @euro_health_beauty_travel is run from Denmark.
3. 176 products, 43 brands, prices in AZN for 101 of them (35 to 365 AZN); the rest are priced on request.
4. Only 3 products sit in Baku right now (Kiko bronzer, WeightWorld Omega-3, Lancome eye care); everything else is ordered and brought.
5. Orders are personal: a message, not a checkout.
6. Every listing began as an Instagram post (date, likes, carousel of slides).
7. 13 expert guides (retinol and summer, SPF, D3+K2, menopause, insulin resistance).
8. Baku is bilingual in practice: Azerbaijani and Russian.
9. The route: a European shop counter, then Baku.
10. The printed thing of this trade: the order message itself, a list with prices.

## Argument (home page)
- Hero: European originals, bought in Europe and brought to Baku. Proof: the real products passing through the frame, with prices.
- Showcase: these are the pieces worth the trip. Proof: four real products, each on its own colour.
- How it works: ordering is a message, not a checkout. Proof: the live order slip built from the basket.
- Brands: 43 brands, with what they cost. Proof: the full line-up with product counts and AZN ranges.
- In Baku now: three products need no waiting. Proof: their photographs.
- About: who does this and how. Proof: real numbers from the catalogue and the guides list.
- CTA: questions answered on WhatsApp.
- Footer: the name, the contacts.

## Direction
pinned-poster (seed 1974351223). Chosen because the two fixed halves of the sentence can be the two ends of the route,
with the real products passing between them.

Redraws and overrides, with reasons:
- type: Epilogue -> Bodoni Moda / Jost (library system `bodoni-jost`). The user explicitly chose a fine serif luxury look.
  Bodoni Moda has no Cyrillic, so Russian display text falls back per glyph to Playfair Display (a didone with Cyrillic).
- section:showcase -> showcase-portrait-on-its-own-ground (the dealt one pinned a stage; two held stages per page at most).
- section:gallery -> gallery-photographs-around-a-heading (dealt curtain was another pin; used for "In Baku now").
- section:about -> about-side-facts-wide-paragraph (dealt one needs portraits of people; none exist and none may be invented).

## The idea
On this page, the route every product travels (bought at a European counter, brought to Baku) becomes the sentence
split by a frame: "Avropada alırıq," holds on the left, "Bakıya gətiririk." on the right, and the real products pass between them.

## The live thing
The basket is the WhatsApp message. As products are added, the visitor reads the exact message that will be sent,
in their language, with each price and an honest total (a range when any price is a range; unpriced items say "price on request").
Fallback without script: every product page has a direct WhatsApp link with that product's message prefilled.

## Content gaps to report
- WhatsApp number is a placeholder in src/config.ts.
- RU/EN: only the summaries exist in the vault; benefits, how-to-use, target and safety notes are Azerbaijani only.
- Several listings repeat the same product name across different posts.
- Guide titles for RU/EN were translated here.

## Critique, final round (after inspector 0 FAIL)
ROUND 3
Seen in one second: a burgundy YSL palette framed between "Avropada alırıq," and "Bakıya gətiririk." in olive Bodoni on bone.
Idea (one sentence): the route Europe to Baku is the split sentence, and the real products travel through the frame between its halves (the supplier's own posts read "from Denmark to Baku").
Live thing: the basket is the WhatsApp message, written live in the "Yazın" panel and the basket drawer, with honest totals.
Layout words by section: hero=split sentence + reel / showcase=portrait on its own colour x4 / steps=one verb per photograph x4 / brands=one-size line-up / in Baku=photographs round a heading / about=side facts + wide paragraph / closing=photograph + colour field / footer=invitation over cropped name.
Scores: design 7.5 · usability 7.5 · creativity 7 · content 7 -> overall 7.3.
Caps applied: creativity held at 7 (the route idea would also fit another Europe-sourcing reseller; Denmark is the specific part).
Top three problems:
1. In Baku band (desktop, below the line-up): its pictures are text-heavy promo covers in mixed treatments, so the band looks busier than the rest. Fix: clean product shots for these three products.
2. Catalogue grid: most covers are Instagram infographics with Azerbaijani text; at card size the text reads as noise beside the editorial home. Fix: packshots per product (content, not code).
3. Length: about 18 desktop screens; the verbs alone are 4.8. Fix if it feels long in review: three verbs, or 100svh panels.

Inspector WARNs kept, with reasons:
- font-not-dealt: the user chose a fine serif; Bodoni Moda + Jost, with Playfair Display for Cyrillic display text.
- pinned-over-picture: the dealt "One verb at a time" blueprint is verbs over photographs; photographs are darkened to 60%.
- no-footage: vault clips are audio-only streams, text-heavy ads or a personal travel clip; no honest loop fits.
