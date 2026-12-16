import type { Lang } from './types';

export interface AzDistrict {
  readonly id: string;
  readonly label: string;
}

export interface AzCity {
  readonly id: string;
  readonly label: Readonly<Record<Lang, string>>;
  readonly districts: readonly AzDistrict[];
}

export const AZ_CITIES: readonly AzCity[] = [
  {
    id: 'baku',
    label: { az: 'Bakı', ru: 'Баку', en: 'Baku' },
    districts: [
      { id: 'bineqedi', label: 'Binəqədi rayonu' },
      { id: 'xetai', label: 'Xətai rayonu' },
      { id: 'xezer', label: 'Xəzər rayonu' },
      { id: 'qaradag', label: 'Qaradağ rayonu' },
      { id: 'nerimanov', label: 'Nərimanov rayonu' },
      { id: 'nesimi', label: 'Nəsimi rayonu' },
      { id: 'nizami', label: 'Nizami rayonu' },
      { id: 'pirallahi', label: 'Pirallahı rayonu' },
      { id: 'sabuncu', label: 'Sabunçu rayonu' },
      { id: 'sebail', label: 'Səbail rayonu' },
      { id: 'suraxani', label: 'Suraxanı rayonu' },
      { id: 'yasamal', label: 'Yasamal rayonu' },
    ],
  },
  {
    id: 'ganja',
    label: { az: 'Gəncə', ru: 'Гянджа', en: 'Ganja' },
    districts: [
      { id: 'kepez', label: 'Kəpəz rayonu' },
      { id: 'ganja_nizami', label: 'Nizami rayonu' },
      { id: 'ganja_merkez', label: 'Gəncə mərkəz / Şəhər daxili' },
    ],
  },
  {
    id: 'sumgayit',
    label: { az: 'Sumqayıt', ru: 'Сумгайыт', en: 'Sumgayit' },
    districts: [
      { id: 'sumgayit_merkez', label: 'Sumqayıt şəhər mərkəzi' },
      { id: 'corat', label: 'Corat qəsəbəsi' },
      { id: 'hz_tagiyev', label: 'Hacı Zeynalabdin qəsəbəsi' },
    ],
  },
  {
    id: 'absheron',
    label: { az: 'Abşeron (Xırdalan)', ru: 'Абшерон (Хырдалан)', en: 'Absheron (Khirdalan)' },
    districts: [
      { id: 'xirdalan', label: 'Xırdalan şəhəri' },
      { id: 'masazir', label: 'Masazır qəsəbəsi' },
      { id: 'saray', label: 'Saray qəsəbəsi' },
      { id: 'mehdiabad', label: 'Mehdiabad qəsəbəsi' },
      { id: 'qobu', label: 'Qobu / Digər qəsəbələr' },
    ],
  },
  {
    id: 'mingachevir',
    label: { az: 'Mingəçevir', ru: 'Мингячевир', en: 'Mingachevir' },
    districts: [{ id: 'mingachevir_city', label: 'Mingəçevir şəhəri' }],
  },
  {
    id: 'lankaran',
    label: { az: 'Lənkəran', ru: 'Лянкяран', en: 'Lankaran' },
    districts: [
      { id: 'lankaran_city', label: 'Lənkəran şəhəri' },
      { id: 'liman', label: 'Liman şəhəri' },
    ],
  },
  {
    id: 'sheki',
    label: { az: 'Şəki', ru: 'Шеки', en: 'Sheki' },
    districts: [{ id: 'sheki_city', label: 'Şəki şəhəri və rayonu' }],
  },
  {
    id: 'nakhchivan',
    label: { az: 'Naxçıvan MR', ru: 'Нахчыван', en: 'Nakhchivan' },
    districts: [
      { id: 'nakhchivan_city', label: 'Naxçıvan şəhəri' },
      { id: 'babek', label: 'Babək rayonu' },
      { id: 'culfa', label: 'Culfa rayonu' },
      { id: 'ordubad', label: 'Ordubad rayonu' },
      { id: 'serur', label: 'Şərur rayonu' },
      { id: 'sahbuz', label: 'Şahbuz rayonu' },
      { id: 'kengerli', label: 'Kəngərli rayonu' },
      { id: 'sederek', label: 'Sədərək rayonu' },
    ],
  },
  {
    id: 'shirvan',
    label: { az: 'Şirvan', ru: 'Ширван', en: 'Shirvan' },
    districts: [{ id: 'shirvan_city', label: 'Şirvan şəhəri' }],
  },
  {
    id: 'quba',
    label: { az: 'Quba', ru: 'Губа', en: 'Quba' },
    districts: [{ id: 'quba_city', label: 'Quba şəhəri və rayonu' }],
  },
  {
    id: 'qusar',
    label: { az: 'Qusar', ru: 'Гусар', en: 'Qusar' },
    districts: [{ id: 'qusar_city', label: 'Qusar şəhəri və rayonu' }],
  },
  {
    id: 'khachmaz',
    label: { az: 'Xaçmaz', ru: 'Хачмаз', en: 'Khachmaz' },
    districts: [
      { id: 'khachmaz_city', label: 'Xaçmaz şəhəri' },
      { id: 'xudat', label: 'Xudat şəhəri' },
      { id: 'nabran', label: 'Nabran' },
    ],
  },
  {
    id: 'qabala',
    label: { az: 'Qəbələ', ru: 'Габала', en: 'Gabala' },
    districts: [{ id: 'qabala_city', label: 'Qəbələ şəhəri və rayonu' }],
  },
  {
    id: 'shamakhi',
    label: { az: 'Şamaxı', ru: 'Шемахы', en: 'Shamakhi' },
    districts: [{ id: 'shamakhi_city', label: 'Şamaxı şəhəri və rayonu' }],
  },
  {
    id: 'ismayilli',
    label: { az: 'İsmayıllı', ru: 'Исмаиллы', en: 'Ismayilli' },
    districts: [{ id: 'ismayilli_city', label: 'İsmayıllı şəhəri və rayonu' }],
  },
  {
    id: 'zaqatala',
    label: { az: 'Zaqatala', ru: 'Загатала', en: 'Zaqatala' },
    districts: [{ id: 'zaqatala_city', label: 'Zaqatala şəhəri və rayonu' }],
  },
  {
    id: 'balaken',
    label: { az: 'Balakən', ru: 'Балакен', en: 'Balakan' },
    districts: [{ id: 'balaken_city', label: 'Balakən şəhəri və rayonu' }],
  },
  {
    id: 'qax',
    label: { az: 'Qax', ru: 'Гах', en: 'Gakh' },
    districts: [{ id: 'qax_city', label: 'Qax şəhəri və rayonu' }],
  },
  {
    id: 'shamkir',
    label: { az: 'Şəmkir', ru: 'Шамкир', en: 'Shamkir' },
    districts: [{ id: 'shamkir_city', label: 'Şəmkir şəhəri və rayonu' }],
  },
  {
    id: 'tovuz',
    label: { az: 'Tovuz', ru: 'Товуз', en: 'Tovuz' },
    districts: [{ id: 'tovuz_city', label: 'Tovuz şəhəri və rayonu' }],
  },
  {
    id: 'qazax',
    label: { az: 'Qazax', ru: 'Газах', en: 'Gazakh' },
    districts: [{ id: 'qazax_city', label: 'Qazax şəhəri və rayonu' }],
  },
  {
    id: 'agstafa',
    label: { az: 'Ağstafa', ru: 'Агстафа', en: 'Aghstafa' },
    districts: [{ id: 'agstafa_city', label: 'Ağstafa şəhəri və rayonu' }],
  },
  {
    id: 'yevlax',
    label: { az: 'Yevlax', ru: 'Евлах', en: 'Yevlakh' },
    districts: [{ id: 'yevlax_city', label: 'Yevlax şəhəri və rayonu' }],
  },
  {
    id: 'barda',
    label: { az: 'Bərdə', ru: 'Барда', en: 'Barda' },
    districts: [{ id: 'barda_city', label: 'Bərdə şəhəri və rayonu' }],
  },
  {
    id: 'goychay',
    label: { az: 'Göyçay', ru: 'Гёйчай', en: 'Goychay' },
    districts: [{ id: 'goychay_city', label: 'Göyçay şəhəri və rayonu' }],
  },
  {
    id: 'agdash',
    label: { az: 'Ağdaş', ru: 'Агдаш', en: 'Agdash' },
    districts: [{ id: 'agdash_city', label: 'Ağdaş şəhəri və rayonu' }],
  },
  {
    id: 'kurdamir',
    label: { az: 'Kürdəmir', ru: 'Кюрдамир', en: 'Kurdamir' },
    districts: [{ id: 'kurdamir_city', label: 'Kürdəmir şəhəri və rayonu' }],
  },
  {
    id: 'salyan',
    label: { az: 'Salyan', ru: 'Сальян', en: 'Salyan' },
    districts: [{ id: 'salyan_city', label: 'Salyan şəhəri və rayonu' }],
  },
  {
    id: 'sabirabad',
    label: { az: 'Sabirabad', ru: 'Сабирабад', en: 'Sabirabad' },
    districts: [{ id: 'sabirabad_city', label: 'Sabirabad şəhəri və rayonu' }],
  },
  {
    id: 'masalli',
    label: { az: 'Masallı', ru: 'Масаллы', en: 'Masally' },
    districts: [{ id: 'masalli_city', label: 'Masallı şəhəri və rayonu' }],
  },
  {
    id: 'celilabad',
    label: { az: 'Cəlilabad', ru: 'Джалилабад', en: 'Jalilabad' },
    districts: [{ id: 'celilabad_city', label: 'Cəlilabad şəhəri və rayonu' }],
  },
  {
    id: 'astara',
    label: { az: 'Astara', ru: 'Астара', en: 'Astara' },
    districts: [{ id: 'astara_city', label: 'Astara şəhəri və rayonu' }],
  },
  {
    id: 'shusha',
    label: { az: 'Şuşa', ru: 'Шуша', en: 'Shusha' },
    districts: [{ id: 'shusha_city', label: 'Şuşa şəhəri' }],
  },
  {
    id: 'khankendi',
    label: { az: 'Xankəndi', ru: 'Ханкенди', en: 'Khankendi' },
    districts: [{ id: 'khankendi_city', label: 'Xankəndi şəhəri' }],
  },
  {
    id: 'agdam',
    label: { az: 'Ağdam', ru: 'Агдам', en: 'Aghdam' },
    districts: [{ id: 'agdam_city', label: 'Ağdam şəhəri və rayonu' }],
  },
  {
    id: 'fuzuli',
    label: { az: 'Füzuli', ru: 'Физули', en: 'Fuzuli' },
    districts: [{ id: 'fuzuli_city', label: 'Füzuli şəhəri və rayonu' }],
  },
  {
    id: 'lachin',
    label: { az: 'Laçın', ru: 'Лачин', en: 'Lachin' },
    districts: [{ id: 'lachin_city', label: 'Laçın şəhəri və rayonu' }],
  },
  {
    id: 'zangilan',
    label: { az: 'Zəngilan', ru: 'Зангилан', en: 'Zangilan' },
    districts: [{ id: 'zangilan_city', label: 'Zəngilan rayonu (Ağalı)' }],
  },
  {
    id: 'other_az',
    label: { az: 'Digər şəhər / rayon', ru: 'Другой город / район', en: 'Other city / district' },
    districts: [{ id: 'other_district', label: 'Şəhər / Rayon mərkəzi (ünvanda qeyd edin)' }],
  },
];

export function findAzCity(cityId: string): AzCity | undefined {
  return AZ_CITIES.find((c) => c.id === cityId);
}

export function getDistrictsForCity(cityId: string): readonly AzDistrict[] {
  return findAzCity(cityId)?.districts ?? [];
}

/** Formats 9 local AZ digits (e.g. "501234567") into "(50) 123 45 67". */
export function formatAzLocalMask(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('994') && digits.length > 9) digits = digits.slice(3);
  else if (digits.startsWith('0') && digits.length > 9) digits = digits.slice(1);
  digits = digits.slice(0, 9);
  if (!digits) return '';
  const p1 = digits.slice(0, 2);
  const p2 = digits.slice(2, 5);
  const p3 = digits.slice(5, 7);
  const p4 = digits.slice(7, 9);
  let out = p1.length === 2 ? `(${p1})` : `(${p1}`;
  if (p2) out += ` ${p2}`;
  if (p3) out += ` ${p3}`;
  if (p4) out += ` ${p4}`;
  return out;
}

/** Masks an E.164 or local AZ phone as "+994 50***67" / "993****14" style for OTP modals. */
export function maskAzPhoneForOtp(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  const local = digits.startsWith('994') && digits.length >= 12 ? digits.slice(3) : digits.slice(-9);
  if (local.length < 4) return '+994 *** ** **';
  return `+994 (${local.slice(0, 2)}) *** ** ${local.slice(-2)}`;
}
