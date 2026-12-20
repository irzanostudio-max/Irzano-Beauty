import type { Lang } from '../lib/types';

export function member(lang: Lang) {
  const tr = (az: string, ru: string, en: string) => ({ az, ru, en })[lang];
  return {
    title: tr('Hesabım','Мой профиль','My account'),
    intro: tr('Sevdiyiniz məhsulları saxlayın, sifarişlərinizi izləyin və alış təcrübənizi paylaşın.','Сохраняйте любимые средства, следите за заказами и делитесь впечатлениями.','Save your favourites, track orders and share your experience.'),
    authAside: tr('Sevimlilərinizi saxlayın və sifarişlərinizi izləyin.','Сохраняйте избранное и следите за заказами.','Save your favourites and track your orders.'),
    login: tr('Daxil ol','Войти','Sign in'),
    register: tr('Qeydiyyat','Регистрация','Create account'),
    logout: tr('Çıxış','Выйти','Sign out'),
    email: tr('E-poçt','Эл. почта','Email'),
    password: tr('Şifrə · ən azı 10 simvol','Пароль · от 10 символов','Password · 10 characters or more'),
    invalid: tr('Məlumatları yoxlayın. Artıq hesabınız varsa, daxil olun.','Проверьте данные. Если у вас уже есть профиль, войдите.','Check your details. If you already have an account, sign in.'),
    limit: tr('Çox sayda cəhd oldu. 15 dəqiqə sonra yenidən sınayın.','Повторите попытку через 15 минут.','Too many attempts. Try again in 15 minutes.'),
    orders: tr('Sifarişlərim','Мои заказы','My orders'),
    empty: tr('Hesaba daxil olaraq verdiyiniz sifarişlər burada görünəcək.','Здесь появятся заказы, оформленные после входа.','Orders placed while signed in will appear here.'),
    checkout: tr('Sifarişi hesabınızdan izləmək üçün daxil olun','Войдите, чтобы отслеживать заказ в профиле','Sign in to track this order from your account'),
    saved: tr('Seçilmişlər','Избранное','Favourites'),
    save: tr('Seçilmişlərə əlavə et','Добавить в избранное','Save to favourites'),
    hint: tr('Məhsulu burada saxlamaq üçün ürəyə toxunun.','Нажмите на сердце, чтобы сохранить товар.','Tap the heart on a product to save it here.'),
    recent: tr('Son baxdıqlarınız','Недавно просмотренные','Recently viewed'),
    clear: tr('Təmizlə','Очистить','Clear'),
    doctor: tr('Dermatoloqla pulsuz konsultasiya','Бесплатная консультация дерматолога','Free dermatologist consultation'),
    ask: tr('Dərinizə uyğun məhsul seçməkdə kömək lazımdır?','Помочь с выбором ухода за кожей?','Need help choosing skincare?'),
    message: tr('Salam, İrzano Beauty vasitəsilə pulsuz konsultasiya almaq istəyirəm.','Здравствуйте! Хочу получить бесплатную консультацию через Irzano Beauty.','Hello, I would like a free consultation through Irzano Beauty.'),
    reviews: tr('Müştəri rəyləri','Отзывы покупателей','Customer reviews'),
    verified: tr('Təsdiqlənmiş alış','Покупка подтверждена','Verified purchase'),
    none: tr('Hələ rəy yoxdur','Пока нет отзывов','No reviews yet'),
    feedback: tr('Rəy yaz və ya yenilə','Написать или обновить отзыв','Write or update a review'),
    rule: tr('Məhsulu hesabınızla sifariş edib təhvil aldıqdan sonra rəy yaza bilərsiniz. Rəy açıq yayımlanır. Şəxsi məlumat yazmayın.','Отзыв доступен после получения заказа, оформленного в профиле. Он виден всем. Не указывайте личные данные.','Review a product after receiving an order placed with your account. Reviews are public. Leave out personal information.'),
    rating: tr('Qiymətiniz','Ваша оценка','Your rating'),
    body: tr('Məhsulla bağlı təcrübəniz necə oldu?','Как вам средство?','How did the product work for you?'),
    publish: tr('Rəyi paylaş','Опубликовать','Publish review'),
    done: tr('Rəyiniz yayımlandı.','Отзыв опубликован.','Your review is live.'),
    denied: tr('Rəy saxlanmadı. Sifarişin təhvil verildiyini və rəy mətnini yoxlayın.','Отзыв не сохранён. Проверьте статус доставки и текст.','Review could not be saved. Check delivery status and review text.'),
    edit: tr('Studiyanın seçimi','Выбор студии','Studio pick'),
  };
}
