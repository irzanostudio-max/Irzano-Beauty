import type { Lang } from '../lib/types';

export function actions(lang: Lang) {
  const tr = (az: string, ru: string, en: string) => ({ az, ru, en })[lang];
  return {
    view: tr('Səbətə bax', 'В корзину', 'View basket'),
    added: (_name = '') => tr('Məhsul səbətə əlavə edildi', 'Товар добавлен в корзину', 'Product added to basket'),
    addedNamed: (name: string) => tr(`${name} səbətə əlavə edildi`, `${name} добавлено в корзину`, `${name} added to basket`),
    bundle: tr('Seçilən məhsullar səbətə əlavə edildi', 'Выбранные товары добавлены в корзину', 'Selected items added to basket'),
    removed: (name: string) => tr(`${name} səbətdən silindi`, `${name} удалено из корзины`, `${name} removed from basket`),
    undo: tr('Geri qaytar', 'Вернуть', 'Undo'),
    restored: tr('Məhsul səbətə qaytarıldı', 'Товар возвращён в корзину', 'Item restored'),
    qty: (qty: number) => tr(`Miqdar dəyişdi · ${qty}`, `Количество изменено · ${qty}`, `Quantity updated · ${qty}`),
    limit: tr('Bu miqdar əlçatan deyil. Daha az seçin.', 'Это количество недоступно. Выберите меньше.', 'This quantity is unavailable. Select fewer items.'),
    variant: tr('Variant seçildi', 'Вариант выбран', 'Option selected'),
    saved: tr('Sevimlilərə əlavə edildi', 'Добавлено в избранное', 'Added to favourites'),
    unsaved: tr('Sevimlilərdən çıxarıldı', 'Удалено из избранного', 'Removed from favourites'),
    favourites: tr('Sevimlilərə bax →', 'В избранное →', 'View favourites →'),
    signIn: tr('Məhsulu saxlamaq üçün daxil olun.', 'Войдите, чтобы сохранить товар.', 'Sign in to save this item.'),
    storage: tr('Brauzer dəyişikliyi yadda saxlaya bilmədi.', 'Браузер не смог сохранить изменение.', 'Your browser could not save this change.'),
    reset: tr('Filtrlər sıfırlandı', 'Фильтры сброшены', 'Filters reset'),
    cleared: tr('Axtarış təmizləndi', 'Поиск очищен', 'Search cleared'),
    recent: tr('Baxış tarixçəsi silindi', 'История просмотров очищена', 'Viewing history cleared'),
    copy: tr('Kopyala', 'Скопировать', 'Copy'),
    copied: tr('Sifariş kodu kopyalandı', 'Код заказа скопирован', 'Order code copied'),
    tracking: tr('İzləmə nömrəsi kopyalandı', 'Номер отслеживания скопирован', 'Tracking number copied'),
    copyFailed: tr('Kodu seçib əl ilə kopyalayın.', 'Выделите и скопируйте код вручную.', 'Select and copy the code manually.'),
    error: tr('Əməliyyat alınmadı. Yenidən cəhd edin.', 'Не удалось выполнить действие. Повторите попытку.', 'Action failed. Please try again.'),
    rate: tr('Çox sayda sorğu oldu. Bir az sonra yenidən sınayın.', 'Слишком много запросов. Повторите позже.', 'Too many requests. Please try again later.'),
    order: tr('Sifariş qəbul edildi', 'Заказ принят', 'Order received'),
    orderMessage: tr('Salam! Saytdan sifariş verdim. Kod', 'Здравствуйте! Заказ на сайте. Код', 'Hello! I ordered on the website. Code'),
    changed: tr('Səbət dəyişib. Sifarişi yenidən yoxlayın.', 'Корзина изменилась. Проверьте заказ.', 'Your basket changed. Review your order again.'),
    route: tr('Bu məhsul üçün uyğun çatdırılma marşrutu yoxdur.', 'Для этого товара нет подходящего маршрута доставки.', 'No eligible delivery route for this item.'),
    checked: tr('Sifariş tapıldı', 'Заказ найден', 'Order found'),
  };
}
