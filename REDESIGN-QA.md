# Irzano Beauty · Lokal qəbul hesabatı · 19.12.2026

**Buraxılış qərarı — gözləyir.** Kod design/irzano-boutique-1219 budağının iş qovluğundadır. Əvvəlki commit edilməmiş dəyişikliklər saxlanılıb. Push, deploy, canlı əməliyyat, ödəniş və xarici bildiriş edilməyib. [Ekran qalereyası](qa/boutique/index.html) lokal saxlanılır.

## Qəbul nəticələri

| Sahə | Status | Sübut və sərhəd |
| --- | --- | --- |
| 01–03, 07 | PASS | home.png, open-final.png. 1672×941 ölçüdə menyu x=61,86, y=18,05, h=54,33 px. Açıq fon y=538,28 px (57,2%). 03-dən şəffaf PNG, 07-dən 39 830 və 85 980 bayt WebP. Fərqli foto kadrı, real kataloq şəkilləri, Sisley birləşdirilmiş məhsulu, ətir və bədən kateqoriyası və 5–10 iş günü mətnləri saxlanıb. Vizual müqayisə əl ilə aparılıb. |
| Ekran və dil | PASS | e2e/boutique.mjs üç dil × 320, 360, 375, 390, 430, 768, 1024, 1280, 1440, 1672, 1920 px. Enter, ox, Escape, fokus, kənara klik, toxunma ilə RU, kataloq sorğusunun və səbətin qorunması. Dil URL ilə saxlanır. 720×450, DPR 2 sınağı həqiqi 200% brauzer böyütməsini əvəz etmir. |
| Alış | PASS | Yerli Chrome-da 5 filtr, Dior axtarışı, qonağın sevimli düyməsindən girişə keçid, məhsul, səbət 1→2→0→2→0 və dolu checkout. Silmə bildirişinin JSON xətası düzəldildi. Qiymət, stok və sifariş qaydaları dəyişməyib. |
| Hesab 04–06 | PASS | Sınaq istifadəçisi ilə redaktə, saxla, imtina, mobil profil, avatar önbaxışı, 480 px PNG-dən 320 px WebP, silmə. Windows-da fayl başqa prosesdə açıq olduqda silinmə gecikə bilər. Yenidən sınaq keçdi. |
| Əlçatanlıq | PASS | axe-core 4.14.1, WCAG 2 A/AA və 2.1 A/AA qaydaları, AZ masaüstü ana səhifə, kataloq, məhsul, giriş, ritual, boş səbət, checkout, əlaqə və brendlər üzrə 0 pozuntu. Mobil azaldılmış hərəkət sınağı, fontkit AZ/RU/₼. Tam WCAG 2.2 sertifikatı deyil. |
| Keyfiyyət | PASS | Node 24.14, npm test 443/443, 54 fayl. npm run check 273 fayl, 0 xəta, 0 xəbərdarlıq, member.ts köhnə execCommand üçün 1 qeyd. build:local 52,13 s. smoke.mjs 6/6, admin marşrutları daxil. Vault Python audit 176 məhsul, 13 bələdçi, 0 xəta. Ayrı lint/format skripti yoxdur. |
| Giriş sərhədləri | PASS | /admin/orders və /admin/business-logic 302, /api/admin/manifest 401. /account, /ru/basket, /en/checkout və /admin/login üçün private, no-store və noindex. API hesab sorğularına mövcud limit və şəxsi keş qaydaları tətbiq edilib. |
| Asılılıqlar | FAIL | npm audit --omit=dev, 8 yüksək və 4 orta. tar üçün uyğun yeniləməni ayrıca sınayın. css-what, path-to-regexp və zod zəncirləri üzrə Astro 5-ə geriləmə və ya adapter/Blob əsas versiya dəyişikliyi məcburi tətbiq edilmədi. Yenilənmiş uyğun asılılıqlarla build və regressiya yoxlamaları tələb olunur. |
| Xarici inteqrasiyalar | NOT RUN | Real Google, poçt, OTP, ödəniş, sifariş göndərmə, canlı admin CRUD və tam hesab həyat dövrü. Yeni e-poçt OTP ilə təsdiqlənir, bağlı Google identifikatoru qorunur. Köhnə ünvandan yenidən təsdiq və OAuth sınağı buraxılışdan əvvəl nəzərdən keçirilməlidir. |
| Tam qəbul | NOT RUN | Bütün məhsul mətnlərinin tərcümə auditi, real cihaz, ekran oxuyucusu, həqiqi 200% zoom, tam link yoxlaması, Lighthouse, sahə ölçüləri, yüksək yük və qəza bərpası. Adminin ayrıca vizual yenilənməsi təxirə salınıb. |

## Ölçmələr və əməliyyat

Chrome, lokal Astro dev, ayrı SQLite nüsxəsi. 1672 px-də ilk resursların transferi əvvəl 5 194 122, sonra 4 545 174 bayt (64 sorğu). Keş və serverin isinməsi fərqli olduğundan sürət artımı iddiası yoxdur. Yeni səhifədə bir ölçmə ilə LCP 2464 ms, CLS 0,008, TTFB 80 ms. 390 px-də CPU 4× ləngimə, 70 ms, 6 Mbit/s ilə LCP 1304 ms, CLS 0, TTFB 84 ms. Vercel statik _astro qovluğundakı bütün JS faylları ayrı gzip ilə 138 391 bayt. Bu rəqəm inline skriptləri əhatə etmir. INP və p75 ölçülməyib.

Canlı kataloqun 30 saniyəlik proses keşi, admin dəyişikliyindən sonra lokal sıfırlama, statik ehtiyat və ana səhifənin 60 s CDN / 300 s yenidən yoxlama qaydası saxlanıldı. Keşlər arasında qiymət və stokun yenilənməsini staging-də sınaqdan keçirin. Təsdiqlənmiş staging, trafik bölgüsü və kvota olmadan yük testi aparılmadı. Təklif edilən ilkin sınaq sintetik mallarla 50 virtual istifadəçi, 90% baxış, 8% səbət, 2% sifariş simulyasiyasıdır. Səhv 1%-ə çatanda, məlumat uyğunsuzluğunda və ya resurs doyanda dayandırın. p50/95/99, DB bağlantıları, CPU, yaddaş, keş və bərpa vaxtını izləyin. İsti GET p95 hədəfi 500 ms, p75 LCP 2,5 s, INP 200 ms, CLS 0,1.

## Təkrar yoxlama və geri dönüş

- Lokal baxış üçün storefront içində npm run preview. Sınaq üçün ayrıca lokal bazanı TURSO_DATABASE_URL ilə seçin, xarici provayderləri deaktiv saxlayın. node e2e/boutique.mjs http://127.0.0.1:4391 və node e2e/smoke.mjs http://127.0.0.1:4391 skriptlərinə çalışan lokal portu verin.
- Sınaq bazası ilə yaradılan lokal build çıxışını yayımlamayın. Asılılıqlar, hüquqlar, profil və sifariş yoxlamaları bağlandıqdan sonra kodu əvvəlki yerli işlə birlikdə nəzərdən keçirin. Səlahiyyət verildikdə Vercel Preview üçün təmiz build hazırlayın. İstehsala ayrıca təsdiqlə keçin.
- Lokal bərpa üçün əvvəlcə cari işi ayrıca saxlayın. ../.irzano-backups/boutique-1219 içindəki faylları eyni nisbi yollara qaytarın və new-files.txt siyahısındakı yeni faylları sonradan dəyişmədiklərini yoxlayıb kənara köçürün. Baza miqrasiyası yoxdur. Buraxılışdan sonra insident baş versə, əvvəlki sabit Vercel versiyasına qayıdın, səbət və sifarişləri yoxlayın, qeydlərdə şəxsi məlumat saxlamayın.

## Fayllar

Dizayn qaydaları və mənşə design.md, hesab quruluşu account-design-exceptions.md sənədindədir. Dəyişmiş və yeni faylların siyahısı aşağıdadır.

- account-design-exceptions.md
- design.md
- e2e/boutique.mjs
- public/brand/app.png
- public/brand/emblem-ink.png
- public/brand/emblem.png
- public/brand/favicon.png
- public/brand/lockup-ink.png
- public/brand/lockup.png
- public/brand/orchid-1672.webp
- public/brand/orchid-960.webp
- public/flags/az.svg
- public/flags/en.svg
- public/flags/ru.svg
- src/components/AuthModal.astro
- src/components/BrandCard.astro
- src/components/Header.astro
- src/components/ProductCard.astro
- src/components/account/AccountShell.astro
- src/components/account/EditProfileModal.astro
- src/components/account/ProfileSection.astro
- src/components/account/SecuritySection.astro
- src/components/home/Brands.astro
- src/components/home/Hero.astro
- src/components/home/Selection.astro
- src/config.ts
- src/i18n/ui.ts
- src/layouts/Base.astro
- src/middleware.ts
- src/pages/[...lang]/account.astro
- src/pages/[...lang]/account/[section].astro
- src/pages/[...lang]/basket.astro
- src/pages/[...lang]/index.astro
- src/pages/[...lang]/routine.astro
- src/scripts/account.ts
- src/scripts/basket-page.ts
- src/styles/account-auth.css
- src/styles/account-dashboard.css
- src/styles/account-modal.css
- src/styles/account.css
- src/styles/boutique-header.css
- src/styles/cards.css
- src/styles/fonts.css
- src/styles/global.css
- src/styles/home.css
- src/styles/pages.css
- src/styles/selection.css
- src/styles/tokens.css
