# İrzano Beauty — Growth & Conversion Playbook

> Temu (`temu.com`) və Trendyol (`trendyol.com`) commerce yanaşmalarının başdan-ayağa review-u və
> İrzano storefront-una uyğunlaşdırılmış tətbiq planı.
>
> **Status:** İcra başladı — Sprint 1-dən 2 P0 elementi tamamlandı (§1-də ✅ ilə işarələnib).
> **Son yenilənmə:** 2026-12-14

İrzano **premium, kurasiya edilmiş, cross-border beauty brendidir** — marketplace deyil.
Buna görə Trendyol-un təmiz/etibarlı strukturunu və Temu-nun **struktur** elementlərini götürürük,
Temu-nun aqressiv/manipulyativ üsullarından (§3) uzaq dururuq.

---

## 0. Səndə artıq mövcud olan güclü tərəflər (təkrar etmə)

| Mövcud mexanizm | Fayl |
| --- | --- |
| Split-parcel qruplaşdırma (Bakı vs Avropa/UK) | `BasketDrawer.astro`, `[...lang]/checkout.astro` |
| 300 USD Smart Customs progress bar (Temu "free-shipping bar"-ının daha ağıllı variantı) | `.customs-bar` |
| ETA / çatdırılma etiketləri (kart + PDP) | `ProductCard.astro:33`, `ProductDetail.astro:64` |
| Variant seçimi + dinamik qiymət | `ProductDetail.astro:153` |
| Facet filtrlər, sort, load-more | `[...lang]/catalog.astro` |
| Analytics event-ləri (`InitiateCheckout`, `fbq`) | `scripts/analytics-client.ts`, `checkout.astro:428` |
| Idempotent sifariş + sifariş izləmə | `checkout.astro:202`, `api/orders` |
| 3 dil (az/ru/en) + WhatsApp konsyerj fallback | `i18n/ui.ts` |

Nəticə: çatışmayan **konversiya və etibar qatlarını** doldururuq, mövcud infrastrukturu yenidən istifadə edirik.

---

## 1. Tətbiq ediləsi 10 əsas yanaşma

### P0 — Yüksək təsir, aşağı/orta zəhmət

**1. Qiymət lövbər etmə (price anchoring)** — *Trendyol + Temu*
- Onlar: üstündən xətt çəkilmiş köhnə qiymət + `%X endirim` nişanı + "Sepette ₺X".
- İrzano: real "Avropa pərakəndə qiyməti → Bakı qiyməti" fərqi (saxta endirim YOX, real dəyər).
- Harada: `ProductCard.astro:66`, `ProductDetail.astro:180`; `lib/price.ts` + `db/schema.ts`-ə `compareAt` sahəsi.

**2. Konkret çatdırılma tarixi** — *Temu "Delivery: Dec 20–25"*
- Onlar: təxmini yox, konkret tarix aralığı → ciddi konversiya artımı.
- İrzano: `nextEuDispatchLabel`, `nextLiquidFlightDate`, cargo ETA artıq var → konkret aralığa çevir ("~22–27 dekabr Bakıda").
- Harada: `lib/checkout.ts`-ə `estimateDeliveryWindow()`; `ProductDetail.astro:64`, `checkout.astro` parcel ETA.

**3. Mobil PDP sticky "Səbətə at" paneli** — *hər ikisində*
- Onlar: qiymət + böyük CTA ekran altında daim qalır.
- İrzano: `ProductDetail.astro:242` formunu mobdə sticky bara çıxar.
- Harada: `styles/pages.css` + kiçik IntersectionObserver script.

**4. Etibar nişanları (trust badges)** — *Trendyol "15 gün iadə / Güvenli ödeme", Temu "Delivery guarantee"*
- İrzano: PDP + checkout-da ikon sırası — "Orijinal məhsul", "Bakı anbarından rəsmi çatdırılma", "Gömrük daxil hesablanıb", "WhatsApp dəstək".
- Harada: `checkout.astro:130` `sla-box`-ı vizual badge sırasına genişləndir.

### P1 — Yüksək təsir, orta zəhmət

**5. Rəy & reytinq sistemi (tam)** — *Trendyol-un əsas gücü* — **seçilmiş yanaşma: tam sistem**
- Onlar: ulduz reytinqi + rəy sayı kartda, foto-rəylər, "ən faydalı rəy".
- İrzano (tam sistem):
  - `db/schema.ts`: `reviews` cədvəli (productId, rating 1–5, ad, mətn, foto blob, təsdiq statusu, createdAt).
  - Admin: `admin/` altında rəy moderasiyası (təsdiq/rədd), yalnız **real** müştəri rəyləri.
  - Müştəri axını: sifarişdən sonra (`/track` və ya sifariş kodu ilə) rəy yazma formu.
  - Vitrin: `ProductCard.astro`-da ulduz + say; `ProductDetail.astro`-da rəy bloku + foto.
  - SEO: `AggregateRating` JSON-LD (`lib/seo.ts`).
  - Instagram paylaşımları (`instagramUrl`) ayrıca "Müştəri paylaşımları" bloku kimi qalır.
- ⚠️ Saxta/generasiya rəy YOX — premium etibarı yalnız real rəylə qorunur.

**6. "Rutini tamamla" / cross-sell** — *Temu add-on, Trendyol "Benzer ürünler"*
- İrzano: mövcud `/routine` konseptini PDP altına "Rutini tamamla" 3–4 kart kimi gətir.
- Harada: `lib/routine.ts` məntiqini yenidən istifadə et; `ProductDetail.astro` sonu.

**7. Wishlist / Favoritlər + qiymət-düşmə bildirişi** — *Trendyol könül nişanı*
- İrzano: kartda ürək ikonu → `localStorage` wishlist (client-only, backend yox). "Qiymət sorğu ilə" məhsullar üçün "qiymət gələndə xəbər ver".
- Harada: `ProductCard.astro:71`; yeni `scripts/wishlist-client.ts` (`basket-client.ts` patterni).

**8. Zəngin filtr + qiymət aralığı slayderi** — *Trendyol*
- İrzano: mövcud kateqoriya/brend/mövcudluğa əlavə — qiymət slayderi, "yalnız endirim", aktiv maddə (retinol / C vit. və s.) facet-ləri.
- Harada: `lib/catalog-query.ts` facet-lərini genişləndir; `catalog.astro:137` filter-sheet.

### P2 — Yaxşı, sonraya

**9. Ana səhifə vitrin lentləri** — *Trendyol "Günün Fırsatları"*
- Mövcud `FEATURED` + `home-products` (`index.astro:77`) blokunu horizontal-scroll lentlərə böl: "Yeni gələnlər", "Bakıda hazır" (`live.inBaku` artıq ayrıdır), "Trend brendlər".

**10. Son baxılanlar (recently viewed)** — *hər ikisində*
- `localStorage`-da son baxılan ID-lər → PDP və ana səhifə altında lent. Backend lazım deyil.

---

## 2. Dark-pattern xəbərdarlığı — Temu-dan GÖTÜRMƏ

Bunlar Temu-da (ucuz/impuls bazarı) işləyir, amma İrzano premium brendində **etibarsızlıq** yaradar:

- ❌ Saxta geri sayım / "almost sold out" taymerləri (real stok datası yoxdursa)
- ❌ Girişdə spin-wheel / kupon pop-up oyunları
- ❌ "X nəfər bu səbətə baxır" kimi süni təcili hisslər (real data yoxdursa)
- ❌ Tam ekran aqressiv reklam modalları
- ❌ Həddən artıq discount-nişanı spam-ı

Əvəzinə İrzano-nun gücü: **kurasiya, orijinallıq, şəffaf gömrük hesablaması, WhatsApp konsyerj xidmət.**

---

## 3. Fayl təsiri xəritəsi (xülasə)

| Yanaşma | Toxunulan fayllar |
| --- | --- |
| Price anchoring | `db/schema.ts`, `lib/price.ts`, `ProductCard.astro`, `ProductDetail.astro` |
| Çatdırılma tarixi | `lib/checkout.ts`, `ProductDetail.astro`, `checkout.astro`, `i18n/ui.ts` |
| Sticky CTA | `styles/pages.css`, `ProductDetail.astro` |
| Trust badges | `checkout.astro`, `ProductDetail.astro`, `i18n/ui.ts` |
| Rəy sistemi | `db/schema.ts`, `admin/*`, `api/*`, `ProductCard.astro`, `ProductDetail.astro`, `lib/seo.ts` |
| Cross-sell | `lib/routine.ts`, `ProductDetail.astro` |
| Wishlist | `scripts/wishlist-client.ts`, `ProductCard.astro`, `Header.astro` |
| Filtr slayderi | `lib/catalog-query.ts`, `catalog.astro` |
| Vitrin lentləri | `[...lang]/index.astro`, `components/home/*` |
| Son baxılanlar | yeni `scripts/recently-viewed.ts`, `ProductDetail.astro`, `index.astro` |

---

## 4. Təklif edilən icra ardıcıllığı

| Mərhələ | İşlər | Effort |
| --- | --- | --- |
| **Sprint 1 (P0)** | Konkret çatdırılma tarixi + mobil sticky CTA + trust badge sırası + price anchoring | Orta |
| **Sprint 2 (P1)** | Tam rəy sistemi (schema + admin moderasiya + vitrin) | Yüksək |
| **Sprint 3 (P1)** | Wishlist + "Rutini tamamla" cross-sell + qiymət slayderi | Orta |
| **Sprint 4 (P2)** | Ana səhifə vitrin lentləri + son baxılanlar | Orta |

---

## 5. Hər işdən əvvəl riayət ediləsi qaydalar

- Immutable patterns, kiçik fokuslu fayllar (`coding-style.md`).
- Dəyişikliklərə əvvəlcə test (TDD) — mövcud `*.test.ts` strukturuna uyğun.
- `schema.ts` dəyişiklikləri additive migrasiya ilə (`db/migrate-additive.test.ts` patterni).
- Yalnız real data ilə sosial sübut — saxta rəy/urgency yoxdur.
