import { pluralRu as plural } from '../lib/plural';
import type { Lang } from '../lib/types';

export const LANG_LABEL: Readonly<Record<Lang, string>> = { az: 'AZ', ru: 'RU', en: 'EN' };
export const HTML_LANG: Readonly<Record<Lang, string>> = { az: 'az', ru: 'ru', en: 'en' };

/** "/catalog" -> "/catalog" (az), "/ru/catalog", "/en/catalog". */
export function localePath(lang: Lang, path: string): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  if (lang === 'az') return clean;
  return clean === '/' ? `/${lang}/` : `/${lang}${clean}`;
}

/** Strips the language prefix from a pathname. */
export function stripLocale(pathname: string): string {
  const stripped = pathname.replace(/^\/(ru|en)(?=\/|$)/, '');
  return stripped === '' ? '/' : stripped;
}

const az = {
  meta: {
    description:
      'Dior, Lancôme, Kiehl’s və daha 40 brendin orijinal kosmetikası: Danimarka, Almaniya və Norveçdən alınır, Bakıya gətirilir. Qiymətlər manatla, sifariş WhatsApp ilə.',
  },
  nav: { catalog: 'Kataloq', brands: 'Brendlər', guides: 'Bələdçilər', basket: 'Səbət', menu: 'Menyu', home: 'Ana səhifə', language: 'Dil' },
  hero: {
    a: 'Avropada alırıq,',
    b: 'Bakıya gətiririk.',
    lead: 'Dior, Lancôme, Kiehl’s və daha 40 brendin orijinal kosmetikası Danimarka, Almaniya və Norveçdəki mağazalardan alınır. Qiymətlər manatla.',
    cta: 'Kataloqa baxın',
  },
  showcase: { title: 'Seçilmiş məhsullar', more: 'Ətraflı' },
  slider: {
    newTitle: 'Yeni məhsullar',
    newLead: 'Kataloqa son əlavə olunanlar.',
    prev: 'Əvvəlki',
    next: 'Növbəti',
    more: 'Ətraflı',
    of: (i: number, n: number) => `${i} / ${n}`,
  },
  breadcrumb: 'Naviqasiya zənciri',
  stepsTitle: 'Sifariş necə verilir',
  aboutTitle: 'Haqqımızda',
  steps: [
    { verb: 'Seçin', text: 'Kataloqdan məhsulu, çaları və sayını seçib səbətə əlavə edin.' },
    { verb: 'Yazın', text: 'Səbət hazır WhatsApp mesajına çevrilir. Bir toxunuşla bizə göndərin.' },
    { verb: 'Alırıq', text: 'Sifarişinizi Danimarka, Almaniya və ya Norveçdəki mağazadan alırıq.' },
    { verb: 'Gətiririk', text: 'Məhsul Avropadan Bakıya gəlir və sizə təhvil verilir.' },
  ],
  slip: {
    title: 'Mesajınız',
    empty: 'Səbət boşdur. Məhsul əlavə etdikcə mesajınız burada yazılacaq.',
    tryIt: 'Nümunə: paleti əlavə edin',
  },
  brands: { heading: 'Brendlər', products: (n: number) => `${n} məhsul`, onRequest: 'qiymət sorğu ilə', all: 'Bütün brendlər' },
  baku: {
    heading: 'Bakıda hazırdır, gözləmədən',
    text: 'Bu məhsullar artıq Bakıdadır: Avropadan gəlməsini gözləmək lazım deyil.',
    link: 'Bakıdakı məhsullar',
  },
  about: {
    paragraph:
      'Irzano Beauty Studio Bakıda Avropa kosmetikasını sevənlər üçündür. Məhsulları Danimarka, Almaniya və Norveçdəki mağazalardan alıb Bakıya gətiririk. Hər məhsulun tərkibini, istifadə qaydasını və kimə uyğun olduğunu yazırıq ki, seçiminizi reklam deyil, dərinizin ehtiyacı müəyyən etsin.',
    from: 'Haradan',
    fromValue: 'Danimarka, Almaniya, Norveç',
    to: 'Hara',
    toValue: 'Bakı, Azərbaycan',
    catalogue: 'Kataloq',
    catalogueValue: (p: number, b: number) => `${p} məhsul, ${b} brend`,
    guides: 'Bələdçilər',
  },
  closing: {
    line: 'Sualınız var? Yazın.',
    text: 'Çalar, dəri tipi, həcm və ya qiymət haqqında soruşun. WhatsApp-da cavab veririk.',
    cta: 'WhatsApp-da yazın',
  },
  footer: {
    invite: 'Yeni gələnlər Instagram-da',
    follow: 'Instagram-da izləyin',
    rights: 'Bakı',
    pictures: 'Şəkillər',
  },
  catalog: {
    title: 'Kataloq',
    lead: (n: number) => `${n} orijinal məhsul. Qiyməti göstərilməyənlər üçün WhatsApp-da soruşun.`,
    search: 'Axtarış',
    searchPlaceholder: 'Brend və ya məhsul',
    category: 'Kateqoriya',
    all: 'Hamısı',
    brand: 'Brend',
    allBrands: 'Bütün brendlər',
    inBaku: 'Yalnız Bakıda olanlar',
    priced: 'Yalnız qiyməti göstərilənlər',
    sort: 'Sıralama',
    sortNew: 'Ən yenilər',
    sortPriceUp: 'Qiymət: artan',
    sortPriceDown: 'Qiymət: azalan',
    count: (n: number) => `${n} məhsul`,
    none: 'Bu seçimə uyğun məhsul yoxdur.',
    reset: 'Filtrləri sıfırla',
  },
  product: {
    priceOnRequest: 'Qiyməti soruşun',
    inBaku: 'Bakıdadır',
    limited: 'Məhdud buraxılış',
    qty: 'Say',
    note: 'Çalar, ölçü və ya variant',
    notePlaceholder: 'Məsələn: çalar 02',
    add: 'Səbətə əlavə et',
    added: 'Səbətdədir',
    ask: 'WhatsApp-da soruşun',
    askMessage: (name: string) => `Salam! Bu məhsul haqqında soruşmaq istəyirəm: ${name}`,
    summary: 'Haqqında',
    volume: 'Həcm və çalarlar',
    actives: 'Əsas aktiv maddələr',
    benefits: 'Faydaları',
    howTo: 'İstifadə qaydası',
    target: 'Kimə uyğundur',
    safety: 'Diqqət',
    more: (brand: string) => `${brand}: digər məhsullar`,
    instagram: 'Instagram-dakı post',
    photos: 'Şəkillər',
    origin: 'Danimarka, Almaniya və ya Norveçdən alınır, Bakıya gətirilir.',
    azOnly: '',
    back: 'Kataloqa qayıt',
  },
  brandPage: { lead: (n: number) => `${n} məhsul kataloqda` },
  guides: {
    title: 'Bələdçilər',
    lead: 'Dəri baxımı və qida əlavələri haqqında qısa, elmi əsaslı bələdçilər.',
    read: 'Oxuyun',
  },
  basket: {
    title: 'Səbət',
    close: 'Bağla',
    empty: 'Səbətiniz boşdur.',
    browse: 'Kataloqa baxın',
    remove: 'Sil',
    send: 'WhatsApp-da göndər',
    preview: 'Göndəriləcək mesaj',
    total: 'Cəmi',
    partial: 'Qiyməti bilinənlər',
    ask: (n: number) => `+ ${n} məhsulun qiyməti soruşulacaq`,
    decrease: 'Azalt',
    increase: 'Artır',
  },
  notFound: { title: 'Səhifə tapılmadı', text: 'Bu ünvanda səhifə yoxdur. Kataloqdan davam edin.' },
};

type Strings = typeof az;

const ru: Strings = {
  meta: {
    description:
      'Оригинальная косметика Dior, Lancôme, Kiehl’s и ещё 40 брендов: покупаем в Дании, Германии и Норвегии, привозим в Баку. Цены в манатах, заказ через WhatsApp.',
  },
  nav: { catalog: 'Каталог', brands: 'Бренды', guides: 'Гиды', basket: 'Корзина', menu: 'Меню', home: 'Главная', language: 'Язык' },
  hero: {
    a: 'Покупаем в Европе,',
    b: 'привозим в Баку.',
    lead: 'Оригинальная косметика Dior, Lancôme, Kiehl’s и ещё 40 брендов из магазинов Дании, Германии и Норвегии. Цены в манатах.',
    cta: 'Смотреть каталог',
  },
  showcase: { title: 'Избранное', more: 'Подробнее' },
  slider: {
    newTitle: 'Новинки',
    newLead: 'Недавно добавлены в каталог.',
    prev: 'Назад',
    next: 'Вперёд',
    more: 'Подробнее',
    of: (i, n) => `${i} из ${n}`,
  },
  breadcrumb: 'Навигационная цепочка',
  stepsTitle: 'Как сделать заказ',
  aboutTitle: 'О нас',
  steps: [
    { verb: 'Выбирайте', text: 'Выберите в каталоге товар, оттенок и количество и добавьте в корзину.' },
    { verb: 'Пишите', text: 'Корзина превращается в готовое сообщение WhatsApp. Отправьте его одним касанием.' },
    { verb: 'Покупаем', text: 'Покупаем ваш заказ в магазине в Дании, Германии или Норвегии.' },
    { verb: 'Привозим', text: 'Товар едет из Европы в Баку и передаётся вам.' },
  ],
  slip: {
    title: 'Ваше сообщение',
    empty: 'Корзина пуста. Добавляйте товары, и сообщение появится здесь.',
    tryIt: 'Пример: добавить палетку',
  },
  brands: { heading: 'Бренды', products: (n) => `${n} ${plural(n, 'товар', 'товара', 'товаров')}`, onRequest: 'цена по запросу', all: 'Все бренды' },
  baku: {
    heading: 'Уже в Баку, без ожидания',
    text: 'Эти товары уже в Баку: не нужно ждать доставки из Европы.',
    link: 'Товары в Баку',
  },
  about: {
    paragraph:
      'Irzano Beauty Studio — для тех, кто в Баку любит европейскую косметику. Мы покупаем товары в магазинах Дании, Германии и Норвегии и привозим их в Баку. О каждом товаре пишем состав, способ применения и кому он подходит, чтобы выбор определяла потребность кожи, а не реклама.',
    from: 'Откуда',
    fromValue: 'Дания, Германия, Норвегия',
    to: 'Куда',
    toValue: 'Баку, Азербайджан',
    catalogue: 'Каталог',
    catalogueValue: (p, b) => `${p} товаров, ${b} брендов`,
    guides: 'Гиды',
  },
  closing: {
    line: 'Есть вопрос? Напишите.',
    text: 'Спросите об оттенке, типе кожи, объёме или цене. Отвечаем в WhatsApp.',
    cta: 'Написать в WhatsApp',
  },
  footer: {
    invite: 'Новинки в Instagram',
    follow: 'Подписаться в Instagram',
    rights: 'Баку',
    pictures: 'Фотографии',
  },
  catalog: {
    title: 'Каталог',
    lead: (n) => `${n} оригинальных товаров. Если цена не указана, спросите в WhatsApp.`,
    search: 'Поиск',
    searchPlaceholder: 'Бренд или товар',
    category: 'Категория',
    all: 'Все',
    brand: 'Бренд',
    allBrands: 'Все бренды',
    inBaku: 'Только в наличии в Баку',
    priced: 'Только с указанной ценой',
    sort: 'Сортировка',
    sortNew: 'Сначала новые',
    sortPriceUp: 'Цена: по возрастанию',
    sortPriceDown: 'Цена: по убыванию',
    count: (n) => `${n} ${plural(n, 'товар', 'товара', 'товаров')}`,
    none: 'Нет товаров по этому выбору.',
    reset: 'Сбросить фильтры',
  },
  product: {
    priceOnRequest: 'Цена по запросу',
    inBaku: 'В Баку',
    limited: 'Лимитированный выпуск',
    qty: 'Количество',
    note: 'Оттенок, объём или вариант',
    notePlaceholder: 'Например: оттенок 02',
    add: 'В корзину',
    added: 'В корзине',
    ask: 'Спросить в WhatsApp',
    askMessage: (name) => `Здравствуйте! Хочу спросить об этом товаре: ${name}`,
    summary: 'О товаре',
    volume: 'Объём и оттенки',
    actives: 'Ключевые активы',
    benefits: 'Преимущества',
    howTo: 'Применение',
    target: 'Кому подходит',
    safety: 'Важно',
    more: (brand) => `${brand}: другие товары`,
    instagram: 'Пост в Instagram',
    photos: 'Фотографии',
    origin: 'Покупаем в Дании, Германии или Норвегии, привозим в Баку.',
    azOnly: 'Подробное описание состава и применения пока есть только на азербайджанском. Спросите нас в WhatsApp, ответим по-русски.',
    back: 'Вернуться в каталог',
  },
  brandPage: { lead: (n) => `${n} ${plural(n, 'товар', 'товара', 'товаров')} в каталоге` },
  guides: {
    title: 'Гиды',
    lead: 'Короткие научно обоснованные гиды по уходу за кожей и добавкам.',
    read: 'Читать',
  },
  basket: {
    title: 'Корзина',
    close: 'Закрыть',
    empty: 'Корзина пуста.',
    browse: 'Смотреть каталог',
    remove: 'Удалить',
    send: 'Отправить в WhatsApp',
    preview: 'Сообщение, которое уйдёт',
    total: 'Итого',
    partial: 'По известным ценам',
    ask: (n) => `+ цена ${n} ${plural(n, 'товара', 'товаров', 'товаров')} по запросу`,
    decrease: 'Меньше',
    increase: 'Больше',
  },
  notFound: { title: 'Страница не найдена', text: 'По этому адресу ничего нет. Продолжите в каталоге.' },
};

const en: Strings = {
  meta: {
    description:
      'Original Dior, Lancôme, Kiehl’s and 40 more brands, bought in Denmark, Germany and Norway and brought to Baku. Prices in manat, orders by WhatsApp.',
  },
  nav: { catalog: 'Catalogue', brands: 'Brands', guides: 'Guides', basket: 'Basket', menu: 'Menu', home: 'Home', language: 'Language' },
  hero: {
    a: 'Bought in Europe,',
    b: 'brought to Baku.',
    lead: 'Original Dior, Lancôme, Kiehl’s and 40 more brands, bought in shops in Denmark, Germany and Norway. Prices in manat.',
    cta: 'See the catalogue',
  },
  showcase: { title: 'Selected pieces', more: 'Details' },
  slider: {
    newTitle: 'New in',
    newLead: 'The latest additions to the catalogue.',
    prev: 'Previous',
    next: 'Next',
    more: 'Details',
    of: (i, n) => `${i} of ${n}`,
  },
  breadcrumb: 'Breadcrumb',
  stepsTitle: 'How ordering works',
  aboutTitle: 'About us',
  steps: [
    { verb: 'Choose', text: 'Pick the product, shade and quantity in the catalogue and add it to the basket.' },
    { verb: 'Write', text: 'The basket becomes a ready WhatsApp message. Send it with one tap.' },
    { verb: 'We buy', text: 'We buy your order in a shop in Denmark, Germany or Norway.' },
    { verb: 'We bring', text: 'It travels from Europe to Baku and is handed to you.' },
  ],
  slip: {
    title: 'Your message',
    empty: 'Your basket is empty. Add products and your message is written here.',
    tryIt: 'Try it: add the palette',
  },
  brands: { heading: 'Brands', products: (n) => `${n} ${n === 1 ? 'product' : 'products'}`, onRequest: 'price on request', all: 'All brands' },
  baku: {
    heading: 'Already in Baku, no waiting',
    text: 'These are in Baku now: no need to wait for them to come from Europe.',
    link: 'Products in Baku',
  },
  about: {
    paragraph:
      'Irzano Beauty Studio is for people in Baku who love European beauty. We buy in shops in Denmark, Germany and Norway and bring the products to Baku. For each one we write down what is in it, how to use it and who it suits, so your choice follows your skin, not an advert.',
    from: 'From',
    fromValue: 'Denmark, Germany, Norway',
    to: 'To',
    toValue: 'Baku, Azerbaijan',
    catalogue: 'Catalogue',
    catalogueValue: (p, b) => `${p} products, ${b} brands`,
    guides: 'Guides',
  },
  closing: {
    line: 'A question? Write to us.',
    text: 'Ask about a shade, your skin type, a size or a price. We answer on WhatsApp.',
    cta: 'Write on WhatsApp',
  },
  footer: {
    invite: 'New arrivals on Instagram',
    follow: 'Follow on Instagram',
    rights: 'Baku',
    pictures: 'Pictures',
  },
  catalog: {
    title: 'Catalogue',
    lead: (n) => `${n} original products. Where no price is shown, ask on WhatsApp.`,
    search: 'Search',
    searchPlaceholder: 'Brand or product',
    category: 'Category',
    all: 'All',
    brand: 'Brand',
    allBrands: 'All brands',
    inBaku: 'In Baku now only',
    priced: 'With a listed price only',
    sort: 'Sort',
    sortNew: 'Newest first',
    sortPriceUp: 'Price: low to high',
    sortPriceDown: 'Price: high to low',
    count: (n) => `${n} ${n === 1 ? 'product' : 'products'}`,
    none: 'Nothing matches this selection.',
    reset: 'Clear filters',
  },
  product: {
    priceOnRequest: 'Price on request',
    inBaku: 'In Baku',
    limited: 'Limited edition',
    qty: 'Quantity',
    note: 'Shade, size or option',
    notePlaceholder: 'For example: shade 02',
    add: 'Add to basket',
    added: 'In your basket',
    ask: 'Ask on WhatsApp',
    askMessage: (name) => `Hello! I'd like to ask about this product: ${name}`,
    summary: 'About',
    volume: 'Size and shades',
    actives: 'Key actives',
    benefits: 'Benefits',
    howTo: 'How to use',
    target: 'Who it suits',
    safety: 'Please note',
    more: (brand) => `More from ${brand}`,
    instagram: 'Instagram post',
    photos: 'Pictures',
    origin: 'Bought in Denmark, Germany or Norway, brought to Baku.',
    azOnly: 'The full notes on ingredients and use are in Azerbaijani for now. Ask us on WhatsApp and we will answer in English.',
    back: 'Back to the catalogue',
  },
  brandPage: { lead: (n) => `${n} ${n === 1 ? 'product' : 'products'} in the catalogue` },
  guides: {
    title: 'Guides',
    lead: 'Short, evidence-based guides on skincare and supplements.',
    read: 'Read',
  },
  basket: {
    title: 'Basket',
    close: 'Close',
    empty: 'Your basket is empty.',
    browse: 'See the catalogue',
    remove: 'Remove',
    send: 'Send on WhatsApp',
    preview: 'The message that will be sent',
    total: 'Total',
    partial: 'Priced items',
    ask: (n) => `+ price of ${n} ${n === 1 ? 'item' : 'items'} on request`,
    decrease: 'Fewer',
    increase: 'More',
  },
  notFound: { title: 'Page not found', text: 'There is nothing at this address. Carry on in the catalogue.' },
};


const STRINGS: Readonly<Record<Lang, Strings>> = { az, ru, en };

export function t(lang: Lang): Strings {
  return STRINGS[lang];
}

type Labels = Readonly<Record<string, Readonly<Record<Lang, string>>>>;

export const CATEGORY_LABELS: Labels = {
  '01_Skincare_Deri_Baximi': { az: 'Dəri baxımı', ru: 'Уход за кожей', en: 'Skincare' },
  '02_Makeup_Dekorativ_Kosmetika': { az: 'Makiyaj', ru: 'Макияж', en: 'Makeup' },
  '03_Hair_Care_Sac_Baximi': { az: 'Saç baxımı', ru: 'Уход за волосами', en: 'Hair care' },
  '04_Fragrance_and_Body': { az: 'Ətir və bədən', ru: 'Парфюм и тело', en: 'Fragrance and body' },
  '05_Supplements_Qida_Elaveleri': { az: 'Qida əlavələri', ru: 'БАДы и витамины', en: 'Supplements' },
  '06_Kids_LEGO_and_Accessories': { az: 'Uşaqlar üçün', ru: 'Детям', en: 'For children' },
  '07_Skincare_and_Health_Guides': { az: 'Bələdçilər', ru: 'Гиды', en: 'Guides' },
};

export const SUBCATEGORY_LABELS: Labels = {
  Serums_and_Treatments: { az: 'Serumlar', ru: 'Сыворотки', en: 'Serums and treatments' },
  Face_Base_Powders_Blush: { az: 'Tonal, pudra, ənlik', ru: 'Тон, пудра, румяна', en: 'Base, powder and blush' },
  Gift_Sets_and_Routines: { az: 'Hədiyyə dəstləri', ru: 'Подарочные наборы', en: 'Gift sets' },
  Cleansers_Toners_Peels: { az: 'Təmizləyici, tonik, pilinq', ru: 'Очищение, тоники, пилинги', en: 'Cleansers, toners and peels' },
  Eye_Care: { az: 'Göz ətrafı', ru: 'Уход вокруг глаз', en: 'Eye care' },
  Eyes_Brows_Lashes: { az: 'Göz, qaş, kirpik', ru: 'Глаза, брови, ресницы', en: 'Eyes, brows and lashes' },
  Serums_Oils_and_Masks: { az: 'Serum, yağ, maska', ru: 'Сыворотки, масла, маски', en: 'Serums, oils and masks' },
  Moisturizers_and_Creams: { az: 'Nəmləndirici kremlər', ru: 'Увлажняющие кремы', en: 'Moisturisers and creams' },
  Hair_Sets_and_Scalp: { az: 'Saç dəstləri, baş dərisi', ru: 'Наборы, кожа головы', en: 'Hair sets and scalp' },
  Lips: { az: 'Dodaqlar', ru: 'Губы', en: 'Lips' },
  Sun_Care_SPF: { az: 'Günəşdən qoruma', ru: 'Защита от солнца', en: 'Sun care' },
  Perfumes_and_Body_Care: { az: 'Ətir və bədən baxımı', ru: 'Парфюм и уход за телом', en: 'Perfume and body care' },
  Makeup_Gift_Sets: { az: 'Makiyaj dəstləri', ru: 'Наборы макияжа', en: 'Makeup sets' },
  Omega_Collagen_Joints: { az: 'Omeqa, kollagen, oynaqlar', ru: 'Омега, коллаген, суставы', en: 'Omega, collagen and joints' },
  Vitamins_and_Minerals: { az: 'Vitamin və minerallar', ru: 'Витамины и минералы', en: 'Vitamins and minerals' },
  Masks_and_Detox: { az: 'Maskalar', ru: 'Маски', en: 'Masks' },
  Kids_Supplements: { az: 'Uşaq vitaminləri', ru: 'Детские витамины', en: 'Children’s supplements' },
  Brushes_and_Tools: { az: 'Fırça və alətlər', ru: 'Кисти и аксессуары', en: 'Brushes and tools' },
  Men_Grooming: { az: 'Kişi baxımı', ru: 'Мужской уход', en: 'Men’s grooming' },
  Shampoos_and_Conditioners: { az: 'Şampun və kondisioner', ru: 'Шампуни и кондиционеры', en: 'Shampoos and conditioners' },
  Women_Metabolic_and_Hormonal: { az: 'Qadın sağlamlığı', ru: 'Женское здоровье', en: 'Women’s health' },
  Original_LEGO: { az: 'Orijinal LEGO', ru: 'Оригинальный LEGO', en: 'Original LEGO' },
  Skincare_Science_and_Routines: { az: 'Dəri baxımı elmi', ru: 'Наука об уходе', en: 'Skincare science' },
  Store_Intro_and_Literacy: { az: 'Mağaza və savadlılıq', ru: 'О магазине', en: 'About the shop' },
  Supplements_and_Health_Science: { az: 'Qida əlavələri elmi', ru: 'Наука о добавках', en: 'Supplement science' },
};

/** Short guide titles; the vault holds only the original Instagram titles, mostly in Azerbaijani. */
export const GUIDE_TITLES: Labels = {
  'De-Ca_TNJKh': { az: 'Mağazamızın beş istiqaməti', ru: 'Пять направлений нашего магазина', en: 'The five sides of our shop' },
  DV2wXx5DcGj: { az: 'Etiketi oxuyun, reklamı yox', ru: 'Читайте состав, а не рекламу', en: 'Read the label, not the advert' },
  DeZagvhjViZ: { az: 'D3 alarkən K2 lazımdırmı?', ru: 'Нужен ли K2 вместе с D3?', en: 'Does vitamin D3 need K2?' },
  DeRYidqjXnD: { az: 'İnsulin rezistentliyi nədir?', ru: 'Что такое инсулинорезистентность?', en: 'What is insulin resistance?' },
  DbitrpVjeWu: { az: 'Oynaq ağrılarına həll yolları', ru: 'Боль в суставах: что поможет', en: 'Joint pain: what helps' },
  DbDO1PPDVys: { az: 'Səhər qulluq rutinim', ru: 'Мой утренний уход', en: 'My morning routine' },
  DZnS51IDTG9: { az: 'Vitaminlər niyə bəzən işləmir?', ru: 'Почему витамины иногда не работают', en: 'Why vitamins sometimes fail' },
  DZfypzuNJZ0: { az: 'Rutini yeniləmək vaxtıdır', ru: 'Пора обновить уход', en: 'Time to refresh the routine' },
  DZYFQngDSRY: { az: 'Günəş kremi: SPF-dən o yana', ru: 'Санскрин: больше, чем SPF', en: 'Sunscreen beyond the SPF number' },
  DX4wsvmte5q: { az: 'Retinol və yay', ru: 'Ретинол и лето', en: 'Retinol and summer' },
  'DXkP-iJjdpL': { az: 'D3, K2 və maqnezium birlikdə', ru: 'D3, K2 и магний вместе', en: 'D3, K2 and magnesium together' },
  DXOVypuDX3z: { az: 'Niyə arıqlaya bilmirik?', ru: 'Почему мы не худеем?', en: 'Why weight will not shift' },
  DQlpw1TjV2z: { az: 'Menopauzada 7 vacib qida maddəsi', ru: '7 важных нутриентов в менопаузе', en: 'Seven key nutrients in menopause' },
};

export function label(map: Labels, key: string, lang: Lang): string {
  return map[key]?.[lang] ?? key.replace(/_/g, ' ');
}
