import type { Lang } from './types';

export type PickupKind = 'hub' | 'branch' | 'locker';

export interface GelAlPickupPoint {
  readonly id: string;
  readonly cityId: string;
  readonly cityLabel: Readonly<Record<Lang, string>>;
  readonly kind: PickupKind;
  readonly name: Readonly<Record<Lang, string>>;
  readonly desc: Readonly<Record<Lang, string>>;
  readonly carriers: readonly string[];
  readonly feeLabel: Readonly<Record<Lang, string>>;
  readonly hours: Readonly<Record<Lang, string>>;
}

export function buildPickupNetwork(bakuHubAddress: string): readonly GelAlPickupPoint[] {
  return [
    {
      id: 'pickup',
      cityId: 'baku',
      cityLabel: { az: 'Bakı', ru: 'Баку', en: 'Baku' },
      kind: 'hub',
      name: {
        az: 'Irzano Bakı Mərkəzi Məntəqəsi (Gəl-Al)',
        ru: 'Центральный пункт выдачи Irzano (Баку)',
        en: 'Irzano Central Baku Pickup Hub',
      },
      desc: {
        az: bakuHubAddress,
        ru: bakuHubAddress,
        en: bakuHubAddress,
      },
      carriers: ['Irzano Bakı', 'Aser', 'Colibri'],
      feeLabel: { az: '0 ₼', ru: '0 ₼', en: '0 ₼' },
      hours: {
        az: 'Hər gün · 10:00–20:00',
        ru: 'Ежедневно · 10:00–20:00',
        en: 'Daily · 10:00–20:00',
      },
    },
    {
      id: 'baku_28may_partner',
      cityId: 'baku',
      cityLabel: { az: 'Bakı', ru: 'Баку', en: 'Baku' },
      kind: 'branch',
      name: {
        az: 'Bakı · 28 May / Nəsimi Karqo Filialı',
        ru: 'Баку · Филиал карго 28 Мая / Насими',
        en: 'Baku · 28 May / Nasimi Cargo Branch',
      },
      desc: {
        az: 'Aser Cargo / Colibri Express / Expargo şəbəkə filialı — dəqiq filial ünvanı SMS və /track ilə bildirilir',
        ru: 'Сеть филиалов Aser / Colibri / Expargo — точный адрес отправляется по SMS и на странице /track',
        en: 'Aser / Colibri / Expargo branch network — exact branch address confirmed via SMS & /track',
      },
      carriers: ['Aser', 'Colibri', 'Expargo'],
      feeLabel: {
        az: 'Təhvildə karqo tarifi',
        ru: 'Тариф карго при получении',
        en: 'Cargo fee on pickup',
      },
      hours: { az: '10:00–20:00', ru: '10:00–20:00', en: '10:00–20:00' },
    },
    {
      id: 'baku_yasamal_partner',
      cityId: 'baku',
      cityLabel: { az: 'Bakı', ru: 'Баку', en: 'Baku' },
      kind: 'branch',
      name: {
        az: 'Bakı · Yasamal / Elmlər Karqo Filialı',
        ru: 'Баку · Филиал карго Ясамал / Элмляр',
        en: 'Baku · Yasamal / Elmlar Cargo Branch',
      },
      desc: {
        az: 'Elmlər Akademiyası / İnşaatçılar zonası — tərəfdaş karqo təhvil məntəqəsi',
        ru: 'Зона Элмляр Академиясы / Иншаатчылар — партнёрский пункт выдачи карго',
        en: 'Elmlar / Inshaatchilar zone — partner cargo pickup branch',
      },
      carriers: ['Aser', 'Colibri', 'Expargo', 'KoliPlus'],
      feeLabel: {
        az: 'Təhvildə karqo tarifi',
        ru: 'Тариф карго при получении',
        en: 'Cargo fee on pickup',
      },
      hours: { az: '10:00–20:00', ru: '10:00–20:00', en: '10:00–20:00' },
    },
    {
      id: 'baku_locker_247',
      cityId: 'baku',
      cityLabel: { az: 'Bakı', ru: 'Баку', en: 'Baku' },
      kind: 'locker',
      name: {
        az: 'Bakı · 24/7 Ağıllı Karqo Avtomatı (Postamat)',
        ru: 'Баку · Постамат 24/7',
        en: 'Baku · 24/7 Smart Parcel Locker',
      },
      desc: {
        az: 'Növbəsiz 24/7 özünəxidmət karqo avtomatı (quru bağlamalar və standart ölçülər üçün)',
        ru: 'Круглосуточный постамат самообслуживания (для сухих посылок стандартного размера)',
        en: '24/7 self-service parcel locker (eligible standard dry parcels)',
      },
      carriers: ['Expargo', 'Postlink'],
      feeLabel: {
        az: 'Təhvildə karqo tarifi',
        ru: 'Тариф карго при получении',
        en: 'Cargo fee on pickup',
      },
      hours: { az: '24/7 Fasiləsiz', ru: '24/7 Круглосуточно', en: '24/7 Always open' },
    },
    {
      id: 'ganja_center_branch',
      cityId: 'ganja',
      cityLabel: { az: 'Gəncə', ru: 'Гянджа', en: 'Ganja' },
      kind: 'branch',
      name: {
        az: 'Gəncə · Mərkəz Tərəfdaş Karqo Filialı (Kəpəz / Nizami)',
        ru: 'Гянджа · Центральный партнёрский филиал карго (Кяпаз / Низами)',
        en: 'Ganja · Central Partner Cargo Branch (Kapaz / Nizami)',
      },
      desc: {
        az: 'Gəncə şəhər mərkəzi — Bakı stoku və Avropa sifarişləri üçün rəsmi Gəl-Al məntəqəsi',
        ru: 'Центр Гянджи — официальный пункт выдачи для товаров из Баку и Европы',
        en: 'Ganja city center — official pickup branch for Baku & European parcels',
      },
      carriers: ['Aser', 'Expargo', 'Colibri'],
      feeLabel: {
        az: 'Regional karqo / Gəl-Al tarifi',
        ru: 'Региональный тариф карго',
        en: 'Regional carrier tariff',
      },
      hours: { az: '10:00–19:00', ru: '10:00–19:00', en: '10:00–19:00' },
    },
    {
      id: 'ganja_locker_247',
      cityId: 'ganja',
      cityLabel: { az: 'Gəncə', ru: 'Гянджа', en: 'Ganja' },
      kind: 'locker',
      name: {
        az: 'Gəncə · 24/7 Abonent Məntəqəsi / Karqo Avtomatı',
        ru: 'Гянджа · Абонентский пункт / Постамат 24/7',
        en: 'Ganja · 24/7 Pickup Point / Parcel Locker',
      },
      desc: {
        az: 'Gəncə abonentləri üçün növbəsiz təhvil məntəqəsi — bağlama çatdıqda SMS/WhatsApp kodu gəlir',
        ru: 'Пункт выдачи без очередей для жителей Гянджи — код приходит по SMS/WhatsApp',
        en: 'Queue-free Ganja pickup point — SMS/WhatsApp pickup code on arrival',
      },
      carriers: ['Expargo', 'Postlink'],
      feeLabel: {
        az: 'Regional Gəl-Al tarifi',
        ru: 'Региональный тариф выдачи',
        en: 'Regional pickup tariff',
      },
      hours: { az: '24/7 Özünəxidmət', ru: '24/7 Самообслуживание', en: '24/7 Self-service' },
    },
    {
      id: 'sumgayit_center_branch',
      cityId: 'sumgayit',
      cityLabel: { az: 'Sumqayıt', ru: 'Сумгайыт', en: 'Sumgayit' },
      kind: 'branch',
      name: {
        az: 'Sumqayıt · Mərkəz Tərəfdaş Karqo Filialı',
        ru: 'Сумгайыт · Центральный филиал карго',
        en: 'Sumgayit · Central Partner Cargo Branch',
      },
      desc: {
        az: 'Sumqayıt şəhər mərkəzi — Aser / Colibri / Expargo filial təhvili',
        ru: 'Центр Сумгайыта — выдача через филиалы Aser / Colibri / Expargo',
        en: 'Sumgayit city center — Aser / Colibri / Expargo branch pickup',
      },
      carriers: ['Aser', 'Colibri', 'Expargo'],
      feeLabel: {
        az: 'Filial tarifi üzrə',
        ru: 'По тарифу филиала',
        en: 'Branch tariff',
      },
      hours: { az: '10:00–19:00', ru: '10:00–19:00', en: '10:00–19:00' },
    },
    {
      id: 'absheron_xirdalan_branch',
      cityId: 'absheron',
      cityLabel: { az: 'Abşeron (Xırdalan)', ru: 'Абшерон (Хырдалан)', en: 'Absheron (Khirdalan)' },
      kind: 'branch',
      name: {
        az: 'Xırdalan · Mərkəz Tərəfdaş Karqo Filialı',
        ru: 'Хырдалан · Центральный филиал карго',
        en: 'Khirdalan · Central Partner Cargo Branch',
      },
      desc: {
        az: 'Xırdalan / Masazır istiqaməti üzrə Gəl-Al təhvil məntəqəsi',
        ru: 'Пункт выдачи для направлений Хырдалан / Масазыр',
        en: 'Pickup branch serving Khirdalan & Masazir',
      },
      carriers: ['Aser', 'Expargo', 'Colibri'],
      feeLabel: {
        az: 'Filial tarifi üzrə',
        ru: 'По тарифу филиала',
        en: 'Branch tariff',
      },
      hours: { az: '10:00–19:00', ru: '10:00–19:00', en: '10:00–19:00' },
    },
    {
      id: 'regions_partner_branch',
      cityId: 'regions',
      cityLabel: { az: 'Digər Regionlar', ru: 'Регионы', en: 'Other Regions' },
      kind: 'branch',
      name: {
        az: 'Regional Tərəfdaş Karqo Filialı (Mingəçevir, Lənkəran, Şəki, Quba, Naxçıvan)',
        ru: 'Региональный филиал карго (Мингячевир, Лянкяран, Шеки, Губа, Нахчыван)',
        en: 'Regional Partner Branch (Mingachevir, Lankaran, Sheki, Quba, Nakhchivan)',
      },
      desc: {
        az: 'Şəhərinizdəki ən yaxın tərəfdaş karqo filialına yönləndirilir (qeyddə şəhəri bildirin)',
        ru: 'Отправка в ближайший партнёрский филиал вашего города (укажите город в примечании)',
        en: 'Routed to the nearest partner cargo branch in your city',
      },
      carriers: ['Aser', 'Expargo', 'Postlink'],
      feeLabel: {
        az: 'Regional daşıyıcı tarifi',
        ru: 'Региональный тариф',
        en: 'Regional carrier rate',
      },
      hours: { az: '10:00–18:00', ru: '10:00–18:00', en: '10:00–18:00' },
    },
  ];
}

export function pickupCities(bakuHubAddress: string, lang: Lang) {
  const seen = new Map<string, string>();
  for (const pt of buildPickupNetwork(bakuHubAddress)) {
    if (!seen.has(pt.cityId)) seen.set(pt.cityId, pt.cityLabel[lang]);
  }
  return [...seen.entries()].map(([id, label]) => ({ id, label }));
}

export function findPickupPoint(id: string, bakuHubAddress: string): GelAlPickupPoint | undefined {
  return buildPickupNetwork(bakuHubAddress).find((pt) => pt.id === id);
}
