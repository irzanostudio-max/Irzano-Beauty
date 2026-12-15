import type { Lang } from '../lib/types';

export function reviewLabels(lang: Lang) {
  const tr = (az: string, ru: string, en: string) => ({ az, ru, en })[lang];
  return {
    write: tr('Rəy yaz', 'Написать отзыв', 'Write a review'),
    edit: tr('Rəyi yenilə', 'Изменить отзыв', 'Edit review'),
    first: tr('Hələ rəy yoxdur. İlk rəyi siz yazın.', 'Отзывов пока нет. Оставьте первый.', 'No reviews yet. Be the first to share yours.'),
    photos: tr('Müştəri fotoları', 'Фото покупателей', 'Customer photos'),
    community: tr('İstifadəçi rəyi', 'Отзыв пользователя', 'Community review'),
    guest: tr('İrzano istifadəçisi', 'Пользователь Irzano', 'Irzano member'),
    author: tr('Ad və soyad (könüllü)', 'Имя и фамилия (необязательно)', 'Name (optional)'),
    variant: tr('Çalar və ya ölçü (könüllü)', 'Оттенок или объём (необязательно)', 'Shade or size (optional)'),
    rule: tr('Təsdiqlənmiş alış nişanı yalnız təhvil verilmiş sifarişlərə aiddir. Digər rəylər üçün e-poçtunuzu təsdiqləyin. Rəy və fotolar açıq yayımlanır. Şəxsi məlumat paylaşmayın.',
      'Значок покупки получают только доставленные заказы. Для других отзывов подтвердите почту. Текст и фото общедоступны. Не указывайте личные данные.',
      'Only delivered orders qualify for a verified purchase badge. Other reviews require a verified email. Reviews and photos are public. Keep personal information private.'),
    claim: tr('Qonaq alışını təsdiqlə', 'Подтвердить гостевой заказ', 'Verify a guest purchase'),
    claimError: tr('Sifariş məlumatlarını və çatdırılma statusunu yoxlayın.', 'Проверьте данные и статус доставки заказа.', 'Check your order details and delivery status.'),
    levels: [tr('Qiymətləndirin','Оцените товар','Rate this product'),tr('Zəif','Плохо','Poor'),tr('Orta','Удовлетворительно','Fair'),tr('Yaxşı','Хорошо','Good'),tr('Çox yaxşı','Очень хорошо','Very good'),tr('Əla','Отлично','Excellent')],
    upload: tr('Foto seçin və ya bura sürükləyin', 'Выберите или перетащите фото', 'Choose photos or drop them here'),
    limit: tr('4 fotoyadək, hər biri 5 MB-dək', 'До 4 фото по 5 МБ', 'Up to 4 photos, 5 MB each'),
    photoError: tr('JPG, PNG və ya WebP seçin. Maksimum 4 foto, hər biri 5 MB.', 'Выберите JPG, PNG или WebP. До 4 фото по 5 МБ.', 'Use JPG, PNG or WebP. Up to 4 photos, 5 MB each.'),
    added: tr('Foto əlavə olundu', 'Фото добавлено', 'Photo added'),
    remove: tr('Fotonu sil', 'Удалить фото', 'Remove photo'),
    helpful: tr('Faydalı', 'Полезно', 'Helpful'),
    voted: tr('Rəy faydalı kimi işarələndi', 'Отзыв отмечен как полезный', 'Marked as helpful'),
    undone: tr('Səsiniz geri götürüldü', 'Голос отменён', 'Vote removed'),
    sort: tr('Sıralama', 'Сортировка', 'Sort by'),
    sorts: { helpful: tr('Ən faydalı','Самые полезные','Most helpful'), new: tr('Ən yeni','Сначала новые','Newest'), high: tr('Ən yüksək ulduz','Сначала высокие оценки','Highest rating'), low: tr('Ən aşağı ulduz','Сначала низкие оценки','Lowest rating') },
    next: tr('Növbəti','Далее','Next'),
    prev: tr('Əvvəlki','Назад','Previous'),
    close: tr('Bağla','Закрыть','Close'),
    hidden: tr('Bu rəy moderasiya səbəbi ilə gizlədilib.','Отзыв скрыт модератором.','This review was hidden by a moderator.'),
    pending: tr('Göndərilir…','Отправка…','Submitting…'),
  };
}
