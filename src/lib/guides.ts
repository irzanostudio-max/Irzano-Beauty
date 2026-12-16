import type { Lang, Product } from './types';

const BOILERPLATE_PREFIXES = [
  'Həkim-mütəxəssis və dəri qulluğu eksperti',
  'Научно-образовательное руководство от эксперт',
  'Evidence-based dermocosmetic and nutritional',
];

const CURATED_GUIDE_EXCERPTS: Readonly<Record<string, Readonly<Record<Lang, string>>>> = {
  'De-Ca_TNJKh': {
    az: 'Həkim məsləhətli qida əlavələri, dəri və yaşa uyğun qulluq vasitələri, orijinal dekorativ kosmetika, gündəlik gigiyena və uşaqlar üçün Danimarka LEGO seçimi.',
    ru: 'Пять основных направлений студии: добавки с врачебным подбором, уход по типу кожи и возрасту, оригинальная декоративная косметика, гигиена и датский LEGO.',
    en: 'Our five core curation pillars: doctor-guided supplements, age- and skin-matched skincare, authentic colour cosmetics, daily hygiene essentials, and Danish LEGO sets.',
  },
  DV2wXx5DcGj: {
    az: 'Mən sizə “alın” demirəm, tərkibi “oxumağı” öyrədirəm: şüşənin içində dəriyə toxunan real maddələri reklam vədlərindən ayırmağın əsasları.',
    ru: 'Разбор этикеток вместо маркетинговых обещаний: как читать активный состав на флаконе и выбирать средства по потребностям кожи.',
    en: 'How to read INCI ingredient labels instead of marketing claims — evaluating the real actives that touch your skin barrier.',
  },
  DeZagvhjViZ: {
    az: 'Gündəlik rasionda 4000 IU Vitamin D3-ü tək qəbul etmək, yoxsa D3 + K2 (MK-7) kompleksini seçmək daha uyğundur? Hər iki formanın tətbiq sahələri.',
    ru: 'Когда достаточно моно-формата Vitamin D3 4000 IU, а в каких случаях нужен синергетический комплекс D3 + K2 (MK-7).',
    en: 'When standalone Vitamin D3 (4000 IU) makes sense versus pairing with Vitamin K2 (MK-7) for targeted calcium utilisation.',
  },
  DeRYidqjXnD: {
    az: 'Hüceyrələrin insulin hormonuna həssaslığının azalması mexanizmi, klinik əlamətlər və metabolik balansı dəstəkləyən qidalanma yanaşması.',
    ru: 'Механизм инсулинорезистентности, ключевые клинические признаки и нутрицевтические подходы к поддержке клеточной чувствительности.',
    en: 'How cellular insulin resistance develops, its clinical signs, and foundational metabolic support strategies.',
  },
  DbitrpVjeWu: {
    az: 'Oynaq və qığırdaq toxumasının komfortu, yaşlanma və fiziki yüklənmə zamanı dəstək verən qlükozamin, kollagen və iltihabəleyhinə aktivlərin icmalı.',
    ru: 'Обзор активных компонентов для комфорта суставов и хрящевой ткани при нагрузках и возрастных изменениях.',
    en: 'Evidence-led nutrients supporting joint comfort, cartilage resilience, and mobility under daily physical load.',
  },
  DbDO1PPDVys: {
    az: 'Quru dəri üçün səhər qulluq rutinində həm serum, həm də krem mərhələsində hialuron turşusunun qat-qat tətbiq edilməsi nümunəsi.',
    ru: 'Пошаговый утренний ритуал для сухой кожи: многослойное увлажнение с сывороткой и кремом на основе гиалуроновой кислоты.',
    en: 'A step-by-step morning hydration routine layering hyaluronic serum and barrier cream for dry skin.',
  },
  DZnS51IDTG9: {
    az: 'Niyə bəzən vitamin qəbulu gözlənilən effekti vermir? Orqanizmdə D3, maqnezium və köməkçi kofaktorların sinergetik sorulma mexanizmi.',
    ru: 'Почему приём отдельных витаминов не всегда даёт результат: роль кофакторов и синергии микроэлементов в усвоении.',
    en: 'Why isolated vitamins sometimes underperform — understanding micronutrient cofactors and synergistic absorption.',
  },
  DZfypzuNJZ0: {
    az: 'Dərinin mövsümi ehtiyacları dəyişdikdə bitən məhsulların əvəzinə daha hədəfli aktiv tərkiblərə keçid planı.',
    ru: 'Когда и как обновлять уходовую полку по мере изменения потребностей кожи: переход к более целенаправленным активам.',
    en: 'Refreshing an emptied skincare rotation with targeted European actives tailored to evolving skin needs.',
  },
  DZYFQngDSRY: {
    az: 'SPF 30 şüaların 97%-ni, SPF 50 isə 98%-ni süzür — günəşdən tam qorunmada UVA / PA sistemi və düzgün yeniləmə miqdarının əhəmiyyəti.',
    ru: 'SPF 30 фильтрует 97% UVB, а SPF 50 — 98%: почему защита определяется системой PA (UVA) и правильным объёмом нанесения.',
    en: 'SPF 30 blocks 97% vs SPF 50 at 98% — why broad-spectrum PA UVA ratings and proper reapplication matter most.',
  },
  DX4wsvmte5q: {
    az: 'Yay aylarında retinol və retinal istifadəsi ətrafındakı miflərə hüceyrə səviyyəsində elmi cavab: axşam tətbiqi və gündüz SPF intizamı.',
    ru: 'Научный разбор летнего применения ретинола и ретиналя: клеточный цикл, вечерняя схема и обязательный дневной SPF.',
    en: 'Cellular science on summer retinoid use: evening application rules paired with strict daytime UV protection.',
  },
  'DXkP-iJjdpL': {
    az: 'Vitamin D3 kalsiumu qana daşıyır, Vitamin K2 onu sümüklərə yönəldir, Maqnezium isə D3-ü aktivləşdirir — birlikdə işləyən qızıl üçlük.',
    ru: 'Золотая тройка D3 + K2 + магний: как магний активирует D3, а K2 направляет кальций именно в костную ткань.',
    en: 'The synergistic Vitamin D3, K2, and Magnesium triad — how cofactors activate absorption and bone utilization.',
  },
  DXOVypuDX3z: {
    az: 'Kortizol (stress hormonu) və yuxu keyfiyyətinin çəki balansına gizli təsiri — metabolizmi sabitləşdirən gündəlik vərdişlər.',
    ru: 'Скрытая связь кортизола и качества сна с контролем веса: практические механизмы баланса обмена веществ.',
    en: 'How elevated cortisol and disrupted sleep architecture affect weight plateaus and metabolic balance.',
  },
  DQlpw1TjV2z: {
    az: 'Menopauza mərhələsində sümük sıxlığı, enerji, yuxu və emosional balansı dəstəkləyən 7 əsas vitamin və mineral bələdçisi.',
    ru: '7 ключевых нутриентов в период менопаузы для поддержки плотности костей, энергии, сна и гормонального комфорта.',
    en: 'Seven essential nutrients supporting bone strength, sleep quality, and energy balance during menopause.',
  },
};

function isBoilerplate(text: string): boolean {
  const clean = (text || '').trim();
  return !clean || BOILERPLATE_PREFIXES.some((p) => clean.startsWith(p));
}

function cleanCaptionSnippet(guide: Product): string {
  const raw = (guide.caption || '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, ' ')
    .replace(/#\S+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!raw) return '';
  const withoutTitle = raw.startsWith(guide.title) ? raw.slice(guide.title.length).trim() : raw;
  const candidate = withoutTitle.length > 48 ? withoutTitle : raw;
  return candidate.length > 210 ? `${candidate.slice(0, 207).trimEnd()}…` : candidate;
}

/**
 * Returns a distinct, factual editorial excerpt for each guide instead of repeating
 * generic boilerplate across the `/guides` index.
 */
export function guideExcerpt(guide: Product, lang: Lang): string {
  const summary = (guide.summary[lang] || '').trim();
  if (!isBoilerplate(summary)) return summary;
  const curated = CURATED_GUIDE_EXCERPTS[guide.id]?.[lang];
  if (curated) return curated;
  if (lang === 'az') {
    const captionSnippet = cleanCaptionSnippet(guide);
    if (captionSnippet) return captionSnippet;
  }
  return summary || guide.summary.az;
}
