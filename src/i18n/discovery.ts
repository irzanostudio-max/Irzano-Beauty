import type { Lang } from '../lib/types';

export function discovery(lang: Lang) {
  const tr = (az: string, ru: string, en: string) => ({ az, ru, en })[lang];
  return {
    search: {
      quickTitle: tr('Populyar axtarışlar və hədəflər', 'Популярные запросы и цели', 'Popular searches & goals'),
      recentTitle: tr('Son baxdıqlarınız', 'Недавно просмотренные', 'Recently viewed'),
      groupBrands: tr('Brendlər', 'Бренды', 'Brands'),
      groupProducts: tr('Məhsullar', 'Товары', 'Products'),
      groupGuides: tr('Elmi bələdçilər', 'Научные гиды', 'Scientific guides'),
      inBakuChip: tr('Bakıda hazırdır', 'В наличии в Баку', 'Ready in Baku'),
      chips: [
        { label: tr('Retinol', 'Ретинол', 'Retinol'), query: 'retinol' },
        { label: tr('SPF 50', 'SPF 50', 'SPF 50'), query: 'spf' },
        { label: tr('Ləkə və parlaqlıq', 'Пигментация', 'Dark spots'), query: 'niacinamide' },
        { label: tr('Nəmləndirmə', 'Увлажнение', 'Hydration'), query: 'hyaluron' },
        { label: tr('Saç baxımı', 'Уход за волосами', 'Hair care'), query: 'sac' },
        { label: tr('Kollagen', 'Коллаген', 'Collagen'), query: 'collagen' },
      ],
    },
    facets: {
      goalTitle: tr('Dəri / Saç hədəfi', 'Цель ухода', 'Skin / Hair goal'),
      activeTitle: tr('Aktiv maddə', 'Активный ингредиент', 'Active ingredient'),
      priceTitle: tr('Qiymət aralığı (₼)', 'Диапазон цены (₼)', 'Price range (₼)'),
      priceMinPlaceholder: tr('Min ₼', 'От ₼', 'Min ₼'),
      priceMaxPlaceholder: tr('Maks ₼', 'До ₼', 'Max ₼'),
      deliveryTitle: tr('Çatdırılma sürəti', 'Скорость доставки', 'Delivery speed'),
      brandSearchPlaceholder: tr('Brend axtar…', 'Поиск бренда…', 'Search brand…'),
      sortRating: tr('Ən yüksək reytinqli', 'По рейтингу', 'Top rated'),
      goals: {
        hydration: tr('Nəmləndirmə və baryer', 'Увлажнение и барьер', 'Hydration & barrier'),
        anti_aging: tr('Yaşlanma əleyhinə', 'Антивозрастной уход', 'Anti-aging'),
        brightening: tr('Ləkə və parlaqlıq', 'От пигментации и сияние', 'Dark spots & brightening'),
        barrier: tr('Həssas dəri və bərpa', 'Чувствительная кожа', 'Sensitive & barrier'),
        blemish: tr('Akne və məsamə', 'Акне и поры', 'Blemish & pores'),
        hair_repair: tr('Saç bərpası', 'Восстановление волос', 'Hair repair'),
        supplements: tr('Vitamin və sağlamlıq', 'Витамины и добавки', 'Supplements & wellness'),
      },
      actives: {
        retinol: tr('Retinol / Retinal', 'Ретинол / Ретиналь', 'Retinol / Retinal'),
        vitamin_c: tr('Vitamin C', 'Витамин C', 'Vitamin C'),
        niacinamide: tr('Niasinamid', 'Ниацинамид', 'Niacinamide'),
        hyaluronic: tr('Hialuron turşusu', 'Гиалуроновая кислота', 'Hyaluronic acid'),
        peptides: tr('Peptidlər', 'Пептиды', 'Peptides'),
        ceramides: tr('Seramidlər', 'Церамиды', 'Ceramides'),
        spf: tr('SPF qoruma', 'SPF защита', 'SPF protection'),
        collagen: tr('Kollagen', 'Коллаген', 'Collagen'),
        omega3: tr('Omeqa-3', 'Омега-3', 'Omega-3'),
        magnesium: tr('Maqnezium', 'Магний', 'Magnesium'),
      },
      deliveries: {
        baku: tr('Bakıda · 1–2 gün', 'В Баку · 1–2 дня', 'In Baku · 1–2 days'),
        eu_standard: tr('Avropa quru · 5–10 gün', 'Европа стандарт · 5–10 дн.', 'EU standard · 5–10 days'),
        eu_liquid: tr('Maye / ətir reysi · 15–30 gün', 'Спецрейс жидкости · 15–30 дн.', 'Liquid / perfume · 15–30 days'),
        uk: tr('UK anbarı · 7–10 gün', 'Склад UK · 7–10 дней', 'UK warehouse · 7–10 days'),
      },
      pricePresets: {
        u50: tr('< 50 ₼', 'До 50 ₼', 'Under 50 ₼'),
        '50_100': tr('50–100 ₼', '50–100 ₼', '50–100 ₼'),
        '100_200': tr('100–200 ₼', '100–200 ₼', '100–200 ₼'),
        '200p': tr('200 ₼+', 'От 200 ₼', '200 ₼+'),
      },
    },
    qa: {
      title: tr('Məhsul sual-cavabları', 'Вопросы и ответы о товаре', 'Product Q&A'),
      lead: tr(
        'Tərkib, dəri uyğunluğu və çatdırılma haqqında sualınızı yazın — mütəxəssis cavabı burada dərc olunur.',
        'Задайте вопрос о составе, типе кожи или доставке — ответ специалиста появится здесь.',
        'Ask about ingredients, skin suitability, or delivery — specialist answers are published here.',
      ),
      allTopics: tr('Hamısı', 'Все', 'All'),
      topics: {
        usage: tr('İstifadə qaydası', 'Применение', 'How to use'),
        skin_type: tr('Dəri tipi', 'Тип кожи', 'Skin type'),
        pregnancy: tr('Hamiləlik / Əmizdirmə', 'Беременность / ГВ', 'Pregnancy / Nursing'),
        pairing: tr('Aktiv uyğunluğu', 'Сочетание активов', 'Active pairing'),
        authenticity: tr('Orijinallıq / Batch', 'Оригинальность / Batch', 'Authenticity / Batch'),
        delivery: tr('Çatdırılma', 'Доставка', 'Delivery'),
        other: tr('Digər', 'Другое', 'Other'),
      },
      expertBadge: tr('Irzano Mütəxəssisi', 'Специалист Irzano', 'Irzano Specialist'),
      responseTime: (mins: number) =>
        mins < 60
          ? tr(`${mins} dəq ərzində cavablandı`, `ответ за ${mins} мин`, `answered in ${mins}m`)
          : tr(`${Math.round(mins / 60)} saat ərzində cavablandı`, `ответ за ${Math.round(mins / 60)} ч`, `answered in ${Math.round(mins / 60)}h`),
      medicalNote: tr(
        'Qeyd: Şəxsi müalicə, hamiləlik və ya xüsusi tibbi vəziyyət üçün həkim və ya əczaçı ilə məsləhətləşin.',
        'Примечание: для индивидуального назначения и при беременности проконсультируйтесь с врачом или фармацевтом.',
        'Note: consult a doctor or pharmacist for personal treatment or pregnancy advice.',
      ),
      empty: tr('Bu məhsul üzrə hələ dərc edilmiş sual yoxdur.', 'По этому товару пока нет опубликованных вопросов.', 'No published questions for this product yet.'),
      askTitle: tr('Sual ver', 'Задать вопрос', 'Ask a question'),
      namePlaceholder: tr('Adınız (məs. Aynur)', 'Ваше имя', 'Your name'),
      topicLabel: tr('Mövzu', 'Тема', 'Topic'),
      questionPlaceholder: tr('Sualınızı yazın (ən azı 8 simvol)…', 'Напишите ваш вопрос (от 8 символов)…', 'Write your question (at least 8 characters)…'),
      submit: tr('Sual göndər', 'Отправить вопрос', 'Submit question'),
      submitted: tr(
        'Sualınız qəbul edildi. Yoxlanış və mütəxəssis cavabından sonra dərc olunacaq.',
        'Ваш вопрос принят. После ответа специалиста он появится на странице.',
        'Question received. It will be published once reviewed and answered by our specialist.',
      ),
    },
    routineCross: {
      title: tr('Rutini tamamla', 'Дополните рутину', 'Complete the routine'),
      lead: tr(
        'Aktiv tərkib və addım uyğunluğuna görə bu məhsulla birlikdə tövsiyə olunanlar.',
        'Подобранные средства, которые дополняют этот продукт без конфликта активов.',
        'Complementary steps matched by active compatibility and routine role.',
      ),
      addSelected: tr('Seçilənləri səbətə əlavə et', 'Добавить выбранные в корзину', 'Add selected to basket'),
      selectedTotal: tr('Seçilmiş dəst', 'Выбранный набор', 'Selected pairing'),
      noneSelected: tr('Ən azı bir məhsul seçin.', 'Выберите хотя бы один товар.', 'Select at least one item.'),
    },
    reviews: {
      all: tr('Hamısı', 'Все', 'All'),
      withPhoto: tr('Fotolu rəylər', 'С фото', 'With photo'),
      skinProfileLabel: tr('Dəri / saç profiliniz (könüllü)', 'Ваш профиль кожи / волос (необязательно)', 'Your skin / hair profile (optional)'),
      photoLabel: tr('Məhsul fotosu əlavə et (könüllü, JPG/PNG/WebP)', 'Фото товара (необязательно, JPG/PNG/WebP)', 'Add product photo (optional, JPG/PNG/WebP)'),
      profiles: {
        '': tr('Seçilməyib', 'Не указано', 'Not specified'),
        dry: tr('Quru dəri', 'Сухая кожа', 'Dry skin'),
        oily: tr('Yağlı dəri', 'Жирная кожа', 'Oily skin'),
        combination: tr('Qarışıq dəri', 'Комбинированная кожа', 'Combination skin'),
        sensitive: tr('Həssas dəri', 'Чувствительная кожа', 'Sensitive skin'),
        hair: tr('Saç baxımı', 'Уход за волосами', 'Hair care'),
      },
      filterNone: tr('Bu filtrə uyğun rəy tapılmadı.', 'По этому фильтру отзывов нет.', 'No reviews match this filter.'),
    },
    alerts: {
      titlePrice: tr('Qiymət məlum olanda xəbər ver', 'Сообщить, когда появится цена', 'Notify me when priced'),
      titleStock: tr('Bakıda stokda olanda xəbər ver', 'Сообщить о наличии в Баку', 'Notify me when in Baku stock'),
      channelWhatsapp: tr('WhatsApp', 'WhatsApp', 'WhatsApp'),
      channelEmail: tr('E-poçt', 'E-mail', 'Email'),
      contactPlaceholderPhone: tr('+994 50 123 45 67', '+994 50 123 45 67', '+994 50 123 45 67'),
      contactPlaceholderEmail: tr('email@example.com', 'email@example.com', 'email@example.com'),
      submit: tr('Bildirişə qoşul', 'Подписаться', 'Notify me'),
      saved: tr('Bildiriş qeydə alındı. Yenilənən kimi sizə xəbər verəcəyik.', 'Подписка оформлена. Мы сообщим вам сразу после обновления.', 'Subscribed. We will notify you as soon as this updates.'),
      duplicate: tr('Bu əlaqə üzrə bildiriş artıq aktivdir.', 'Уведомление для этого контакта уже активно.', 'An alert for this contact is already active.'),
      invalidContact: tr('Düzgün WhatsApp nömrəsi və ya e-poçt ünvanı daxil edin.', 'Введите корректный номер WhatsApp или e-mail.', 'Enter a valid WhatsApp number or email address.'),
    },
    basketPlus: {
      selectAll: tr('Hamısını seç', 'Выбрать все', 'Select all'),
      deselectAll: tr('Seçimi ləğv et', 'Снять выбор', 'Deselect all'),
      selectedCount: (sel: number, total: number) =>
        tr(`${sel} / ${total} seçilib`, `Выбрано ${sel} из ${total}`, `${sel} of ${total} selected`),
      noneSelectedHint: tr('Rəsmiləşdirmək üçün ən azı 1 məhsul seçin.', 'Выберите хотя бы 1 товар для оформления.', 'Select at least 1 item to proceed.'),
      splitLimitBtn: tr('300 USD daxilində saxla', 'Уложить в 300 USD', 'Keep within 300 USD'),
      splitApplied: (moved: number) =>
        tr(
          `${moved} məhsul növbəti sifariş üçün saxlanıldı (300 USD limiti daxilində).`,
          `${moved} поз. отложены для следующего заказа (в пределах 300 USD).`,
          `${moved} item(s) saved for your next order to stay within 300 USD.`,
        ),
      savedForLaterTag: tr('Növbəti sifariş üçün saxlanıldı', 'Отложено на следующий заказ', 'Saved for next order'),
      weightHeadroomTitle: (freeGrams: number) =>
        tr(
          `Almaniya quru bağlamanızda əlavə karqo haqqı olmadan ~${freeGrams} q yer qalıb`,
          `В вашей сухой посылке из Германии свободно ~${freeGrams} г без доплаты за вес`,
          `Your EU dry parcel has ~${freeGrams} g left within its current weight bracket`,
        ),
      weightHeadroomLead: tr(
        'Eyni 250 q tarifinə sığan yüngül əlavələr:',
        'Лёгкие товары, которые помещаются в тот же тариф до 250 г:',
        'Lightweight items that fit inside the same 250 g carrier bracket:',
      ),
      costSummaryTitle: tr('Xərc və Gömrük Xülasəsi', 'Детализация стоимости и таможни', 'Cost & Customs Summary'),
      costProducts: tr('Seçilmiş məhsullar', 'Выбранные товары', 'Selected products'),
      costCargo: tr('Təxmini karqo (təhvildə)', 'Ориентировочное карго (при получении)', 'Est. cargo (paid at pickup)'),
      costCustomsOk: tr('Gömrük rüsumu: 0 ₼ (300 USD limiti daxilində)', 'Таможенная пошлина: 0 ₼ (в пределах 300 USD)', 'Customs duty: 0 ₼ (within 300 USD limit)'),
      costCustomsOver: tr('300 USD limitini aşır — rəsmi Smart Customs rüsumu tətbiq oluna bilər', 'Превышает лимит 300 USD — возможна пошлина Smart Customs', 'Exceeds 300 USD — official Smart Customs duty may apply'),
      costDelivery: (isCourier: boolean) =>
        isCourier
          ? tr('Kuryer: ünvana görə təsdiqdə bildirilir', 'Курьер: уточняется по адресу', 'Courier: confirmed by address')
          : tr('Bakı təhvil məntəqəsi: 0 ₼', 'Пункт выдачи в Баку: 0 ₼', 'Baku pickup hub: 0 ₼'),
      lineToggledOn: tr('Məhsul bu sifarişə daxil edildi', 'Товар включён в заказ', 'Included in this order'),
      lineToggledOff: tr('Məhsul növbəti sifariş üçün saxlanıldı', 'Товар отложен на следующий заказ', 'Saved for next order'),
    },
    reorder: {
      button: tr('Yenidən səbətə əlavə et', 'Повторить в корзину', 'Add order again to basket'),
      addedAll: (n: number) =>
        tr(`${n} məhsul cari qiymətlərlə səbətə əlavə edildi`, `${n} товаров добавлены по актуальным ценам`, `${n} items added at current prices`),
      addedPartial: (added: number, skipped: number) =>
        tr(
          `${added} məhsul səbətə əlavə edildi · ${skipped} məhsul hazırda mövcud deyil`,
          `${added} добавлено · ${skipped} сейчас недоступны`,
          `${added} added · ${skipped} currently unavailable`,
        ),
      noneAvailable: tr('Bu sifarişdəki məhsullar hazırda əlçatan deyil.', 'Товары из этого заказа сейчас недоступны.', 'Items from this order are currently unavailable.'),
    },
    installment: {
      line: (months: number, monthlyAzn: number) =>
        tr(`${months} aylıq taksitlə ayda ~${monthlyAzn} ₼`, `Рассрочка на ${months} мес. ~${monthlyAzn} ₼/мес`, `Available in ${months} monthly installments (~${monthlyAzn} ₼/mo)`),
    },
    catalogHud: {
      eyebrow: tr('AVROPA · DANİMARKA · ALMANİYA · UK → BAKI', 'ЕВРОПА · ДАНИЯ · ГЕРМАНИЯ · UK → БАКУ', 'EUROPE · DENMARK · GERMANY · UK → BAKU'),
      customsLabel: tr('Aylıq Smart Customs Limiti', 'Месячный лимит Smart Customs', 'Monthly Smart Customs Allowance'),
      customsRemaining: (usd: number, limit: number) =>
        tr(`${usd} / ${limit} USD qalıb`, `осталось ${usd} / ${limit} USD`, `${usd} / ${limit} USD left`),
      customsOver: (overUsd: number) =>
        tr(`Limit +${overUsd} USD aşılır · hissəli göndəriş`, `Лимит превышен на ${overUsd} USD`, `Over limit by ${overUsd} USD · split parcel`),
      bakuExempt: tr('Bakı stoku 0 USD gömrük limitindən sayılır', 'Товары в Баку не тратят лимит 300 USD', 'Baku stock uses 0 USD of monthly allowance'),
      ribbonLabel: tr('Kateqoriyaya görə sürətli keçid', 'Быстрый выбор категории', 'Quick category switcher'),
      inBakuShort: tr('Bakıda hazır', 'В Баку', 'Ready in Baku'),
      pricedShort: tr('Qiyməti bəlli', 'С ценой', 'Priced only'),
      under100Short: tr('100 ₼-dək', 'До 100 ₼', 'Under 100 ₼'),
      searchHint: tr('Axtarış üçün / basın', 'Нажмите / для поиска', 'Press / to search'),
      activeCountLabel: tr('Aktiv filtr', 'Активные фильтры', 'Active filters'),
      didYouMean: tr('Bunu nəzərdə tuturdunuz?', 'Возможно, вы искали:', 'Did you mean:'),
      relaxFilter: tr('Bütün filtrləri sıfırla və yenidən bax', 'Сбросить все фильтры', 'Clear all filters and show full catalogue'),
    },
    editorial: {
      closingEyebrow: tr('ŞƏXSİ KONSYERJ · BAKI ATELYESİ', 'ПЕРСОНАЛЬНЫЙ КОНСЬЕРЖ · БАКУ', 'PRIVATE CONCIERGE · BAKU'),
      closingSecondaryCta: tr('Konsyerj & Əlaqə', 'Консьерж и Контакты', 'Atelier Concierge'),
      bakuMastEyebrow: tr('BAKI LOKAL ANBARI · GÖMRÜKSÜZ · 1–2 İŞ GÜNÜ', 'СКЛАД В БАКУ · БЕЗ ПОШЛИНЫ · 1–2 РАБ. ДНЯ', 'BAKU LOCAL HUB · DUTY EXEMPT · 1–2 BUSINESS DAYS'),
      bakuMastTitle: tr('Bakıda Hazır Seçim', 'В наличии в Баку', 'Ready in Baku Hub'),
      bakuMastLead: (count: number) =>
        tr(
          `${count} orijinal məhsul artıq Bakıdadır — karqo haqqı 0 ₼, aylıq 300 USD gömrük limitindən sayılmır və 1–2 iş gününə təhvil verilir.`,
          `${count} оригинальных товаров уже в Баку — 0 ₼ за карго, не расходует месячный лимит 300 USD и выдача за 1–2 рабочих дня.`,
          `${count} original items are already in Baku — 0 ₼ cargo fee, exempt from the 300 USD monthly limit, ready in 1–2 business days.`,
        ),
      bakuMastReset: tr('Tam Avropa kataloquna qayıt', 'Перейти ко всему каталогу', 'View full European catalogue'),
      routineMastEyebrow: tr('FƏRDİ KLİNİK REJİM · 3 ADDIMLI DÜSTUR', 'КЛИНИЧЕСКИЙ УХОД · 3 ШАГА', 'CLINICAL REGIMEN · 3-STEP FORMULA'),
      routineStepTag: tr('ADDIM', 'ШАГ', 'STEP'),
      routineActivesLabel: tr('Əsas aktivlər', 'Ключевые активы', 'Key actives'),
      routineWhyMatched: tr('Dəri hədəfinə uyğun seçim', 'Подбор по цели ухода', 'Matched to goal'),
      routineCustomsMeter: tr('Dəst gömrük yükü', 'Таможенная нагрузка набора', 'Routine customs impact'),
      routineInstantLabel: tr('Dəstin avtomatik yığılma kriteriyası', 'Критерии автоматического подбора', 'Automated selection criteria'),
      brandsMastEyebrow: tr('AVROPA KOSMETİKA EVLƏRİ · RƏSMİ MƏNBƏLƏR', 'ЕВРОПЕЙСКИЕ ДОМА · ОФИЦИАЛЬНЫЕ БУТИКИ', 'EUROPEAN MAISON HOUSES · VERIFIED SOURCES'),
      brandsSearchPlaceholder: tr('Brend adı ilə axtar (məs. Dior, Medik8, Lancôme)…', 'Поиск бренда (напр. Dior, Medik8, Lancôme)…', 'Search a house (e.g. Dior, Medik8, Lancôme)…'),
      brandsShowingCount: (shown: number, totalHouses: number) =>
        tr(`${shown} / ${totalHouses} brend`, `${shown} из ${totalHouses} брендов`, `${shown} of ${totalHouses} houses`),
      brandsInBakuCount: (n: number) => tr(`${n} brenddə Bakı stoku`, `${n} брендов в наличии в Баку`, `${n} houses ready in Baku`),
      brandsEmpty: tr('Axtarışa uyğun brend tapılmadı.', 'Бренд по вашему запросу не найден.', 'No brand matches your search.'),
      brandsReset: tr('Hamısını göstər', 'Показать все', 'Show all'),
      brandDetailEyebrow: tr('AVROPA EVİ · ORİJİNAL KOLLEKSİYA', 'ЕВРОПЕЙСКИЙ ДОМ · ОРИГИНАЛЬНАЯ КОЛЛЕКЦИЯ', 'EUROPEAN HOUSE · AUTHENTIC COLLECTION'),
      brandDetailInBaku: (n: number) =>
        tr(`${n} məhsul Bakıda hazırdır`, `${n} в наличии в Баку`, `${n} ready in Baku`),
      contactMastEyebrow: tr('BAKI KONSYERJ XİDMƏTİ · 7/7 DƏSTƏK', 'КОНСЬЕРЖ-СЛУЖБА БАКУ · 7/7 ПОДДЕРЖКА', 'BAKU CONCIERGE DESK · 7/7 ASSISTANCE'),
      contactHoursLabel: tr('İş saatları', 'Часы работы', 'Hours'),
      contactHoursValue: tr('Hər gün · 10:00–22:00 (Bakı vaxtı)', 'Ежедневно · 10:00–22:00 (Баку)', 'Daily · 10:00–22:00 (AZT)'),
      contactOrdersRole: tr('LOGİSTİKA & SİFARİŞ XƏTTİ', 'ЛОГИСТИКА И ЗАКАЗЫ', 'LOGISTICS & ORDERS DESK'),
      contactConsultRole: tr('KLİNİK RİTUAL MƏSLƏHƏTÇİSİ', 'КЛИНИЧЕСКИЙ КОНСУЛЬТАНТ', 'CLINICAL RITUAL ADVISORY'),
      contactHubEyebrow: tr('TƏHVİL MƏNTƏQƏSİ & ZƏMANƏT', 'ПУНКТ ВЫДАЧИ И ГАРАНТИИ', 'BAKU PICKUP HUB & ASSURANCE'),
      contactTrackBtn: tr('Sifarişi /track üzərindən izlə', 'Отследить заказ (/track)', 'Track your order (/track)'),
      contactPoliciesBtn: tr('Orijinallıq & Gömrük şərtləri', 'Условия оригинала и таможни', 'Authenticity & Customs policy'),
      guidesMastEyebrow: tr('ELMİ BƏLƏDÇİLƏR · DƏRİ VƏ QİDA ELMİ', 'НАУЧНЫЕ ГИДЫ · КОЖА И НУТРИЦИОЛОГИЯ', 'SCIENTIFIC GUIDES · DERMATOLOGY & WELLNESS'),
      guidesCountLabel: (n: number) => tr(`${n} ekspert bələdçisi`, `${n} экспертных гидов`, `${n} curated guides`),
      guidesReadCta: tr('Bələdçini oxu →', 'Читать гид →', 'Read guide →'),
      policiesMastEyebrow: tr('ORİJİNALLIQ PASPORTU · SMART CUSTOMS · SLA ZƏMANƏTİ', 'ПАСПОРТ ПОДЛИННОСТИ · SMART CUSTOMS · SLA', 'AUTHENTICITY PASSPORT · SMART CUSTOMS · SLA'),
      aboutMastEyebrow: tr('ATELYE HAQQINDA · AVROPADAN BAKIYA', 'О СТУДИИ · ИЗ ЕВРОПЫ В БАКУ', 'THE ATELIER · EUROPE TO BAKU'),
      aboutProofEyebrow: tr('VERİFİKASİYA OLUNMUŞ SİFARİŞLƏR · İNSTAGRAM ARXİVİ', 'ПОДТВЕРЖДЁННЫЕ ДОСТАВКИ · АРХИВ', 'VERIFIED DELIVERIES · CLIENT ARCHIVE'),
      trackMastEyebrow: tr('CANLI İZLƏMƏ · BATCH KOD & SMART CUSTOMS', 'ОТСЛЕЖИВАНИЕ ЗАКАЗА · BATCH И SMART CUSTOMS', 'LIVE TRACKING · BATCH PASSPORT & SMART CUSTOMS'),
      checkoutMastEyebrow: tr('TƏHLÜKƏSİZ RƏSMİLƏŞDİRMƏ · 300 USD GÖMRÜK KALKULYATORU', 'ОФОРМЛЕНИЕ ЗАКАЗА · ТАМОЖЕННЫЙ ЛИМИТ 300 USD', 'SECURE CHECKOUT · 300 USD CUSTOMS CALCULATOR'),
    },
  };
}
