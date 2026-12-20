import type { Lang } from '../lib/types';

/**
 * Copy for the authenticated account experience (dashboard, profile, addresses, security,
 * notifications). Azerbaijani first, then Russian and English — same tr() pattern as the rest of i18n.
 */
export function account(lang: Lang) {
  const tr = (az: string, ru: string, en: string) => ({ az, ru, en })[lang];
  return {
    // Shell
    home: tr('Ana səhifə', 'Главная', 'Home'),
    resendCode:tr('Yenidən göndər','Отправить снова','Resend code'),
    expired: tr('Kodun vaxtı bitdi. Dəyişikliyi ləğv edib yeni kod istəyin.', 'Срок действия кода истёк. Отмените изменение и запросите новый код.', 'This code has expired. Cancel the change and request a new code.'),
    codeError:tr('Kod yanlışdır və ya vaxtı bitib.','Код неверен или истёк.','Invalid or expired code.'),
    later:tr('Bir qədər gözləyib yenidən cəhd edin.','Подождите и повторите попытку.','Wait before trying again.'),
    same:tr('Yeni ünvan cari ünvandan fərqli olmalıdır.','Введите другой адрес.','Choose a different address.'),
    fresh:tr('Təhlükəsizlik üçün yenidən daxil olun.','Войдите снова для подтверждения.','Sign in again to confirm.'),
    disconnect:tr('Google bağlantısını kəs','Отключить Google','Disconnect Google'),
    connect:tr('Google hesabını bağla','Подключить Google','Link Google'),
    guard:tr('Əvvəlcə başqa giriş üsulu əlavə edin.','Сначала добавьте другой способ входа.','Add another sign-in method first.'),
    seen:tr('Son aktivlik','Последняя активность','Last active'),
    zoom:tr('Yaxınlaşdır','Масштаб','Zoom'),
    camera:tr('Kamera','Камера','Camera'),
    badName:tr('Adı və ya soyadı yoxlayın.','Проверьте имя или фамилию.','Check your first or last name.'),
    cabinet: tr('Şəxsi kabinet', 'Личный кабинет', 'Personal area'),
    menu: tr('Hesab menyusu', 'Меню профиля', 'Account menu'),

    // Navigation
    nav: {
      overview: tr('Hesabım', 'Мой профиль', 'My account'),
      profile: tr('Profil məlumatları', 'Данные профиля', 'Profile'),
      orders: tr('Sifarişlərim', 'Мои заказы', 'My orders'),
      favorites: tr('Sevimlilərim', 'Избранное', 'Favourites'),
      addresses: tr('Ünvanlarım', 'Мои адреса', 'Addresses'),
      security: tr('Təhlükəsizlik', 'Безопасность', 'Security'),
      notifications: tr('Bildirişlər', 'Уведомления', 'Notifications'),
      logout: tr('Çıxış', 'Выйти', 'Sign out'),
    },

    // Overview
    greeting: tr('Xoş gəldiniz', 'Добро пожаловать', 'Welcome'),
    overviewIntro: tr('Hesabınızı, sifarişlərinizi və seçimlərinizi bir yerdən idarə edin.', 'Управляйте профилем, заказами и предпочтениями в одном месте.', 'Manage your profile, orders and preferences in one place.'),
    recentOrder: tr('Son sifariş', 'Последний заказ', 'Latest order'),
    noOrdersYet: tr('Hələ sifarişiniz yoxdur.', 'У вас пока нет заказов.', 'You have no orders yet.'),
    goCatalog: tr('Kataloqa keç', 'Перейти в каталог', 'Browse the catalogue'),
    savedCount: tr('Seçilmiş məhsullar', 'Избранные товары', 'Saved products'),
    defaultAddress: tr('Əsas ünvan', 'Основной адрес', 'Default address'),
    noDefaultAddress: tr('Əsas ünvan təyin edilməyib.', 'Основной адрес не задан.', 'No default address set.'),
    manage: tr('İdarə et', 'Управлять', 'Manage'),
    viewAll: tr('Hamısına bax', 'Показать все', 'View all'),

    // Profile
    profileIntro: tr('Şəxsi məlumatlarınızı idarə edin.', 'Управляйте личными данными.', 'Manage your personal information.'),
    photo: tr('Profil şəkli', 'Фото профиля', 'Profile photo'),
    photoHint: tr('JPG, PNG və ya WebP · maksimum 5 MB', 'JPG, PNG или WebP · не более 5 МБ', 'JPG, PNG or WebP · 5 MB max'),
    changePhoto: tr('Şəkli dəyiş', 'Изменить фото', 'Change photo'),
    removePhoto: tr('Şəkli sil', 'Удалить фото', 'Remove photo'),
    personalData: tr('Şəxsi məlumatlar', 'Личные данные', 'Personal details'),
    firstName: tr('Ad', 'Имя', 'First name'),
    lastName: tr('Soyad', 'Фамилия', 'Last name'),
    fullName: tr('Ad və soyad', 'Имя и фамилия', 'Full name'),
    email: tr('E-poçt ünvanı', 'Эл. почта', 'Email'),
    phone: tr('Telefon nömrəsi', 'Номер телефона', 'Phone number'),
    language: tr('Üstün dil', 'Предпочитаемый язык', 'Preferred language'),
    notSet: tr('Təyin edilməyib', 'Не указано', 'Not set'),
    verified: tr('Təsdiqlənib', 'Подтверждён', 'Verified'),
    unverified: tr('Təsdiqlənməyib', 'Не подтверждён', 'Not verified'),
    connectedGoogle: tr('Google ilə bağlı', 'Подключён Google', 'Connected with Google'),
    edit: tr('Redaktə et', 'Редактировать', 'Edit'),
    change: tr('Dəyiş', 'Изменить', 'Change'),
    securityQuick: tr('Giriş və təhlükəsizlik', 'Вход и безопасность', 'Sign-in and security'),
    changePassword: tr('Şifrəni dəyiş', 'Изменить пароль', 'Change password'),

    // Edit modal
    editTitle: tr('Profili redaktə et', 'Редактировать профиль', 'Edit profile'),
    save: tr('Yadda saxla', 'Сохранить', 'Save'),
    cancel: tr('Ləğv et', 'Отмена', 'Cancel'),
    close: tr('Bağla', 'Закрыть', 'Close'),
    saved: tr('Məlumatlar yeniləndi.', 'Данные обновлены.', 'Your details were updated.'),
    saveFailed: tr('Dəyişiklik saxlanmadı. Yenidən cəhd edin.', 'Не удалось сохранить. Попробуйте снова.', 'Could not save. Please try again.'),
    noChanges: tr('Dəyişiklik yoxdur', 'Нет изменений', 'No changes'),
    discardTitle: tr('Dəyişikliklər saxlanılmasın?', 'Отменить изменения?', 'Discard changes?'),
    discardBody: tr('Saxlanmamış dəyişiklikləriniz var.', 'У вас есть несохранённые изменения.', 'You have unsaved changes.'),
    discard: tr('İmtina et', 'Отменить', 'Discard'),
    keepEditing: tr('Redaktəyə davam et', 'Продолжить', 'Keep editing'),
    emailChangeHint: tr('E-poçtu dəyişmək ayrıca təsdiq tələb edir.', 'Смена почты требует отдельного подтверждения.', 'Changing your email needs a separate confirmation.'),

    // Avatar errors
    avatarTooLarge: tr('Şəkil çox böyükdür (maksimum 5 MB).', 'Файл слишком большой (макс. 5 МБ).', 'The image is too large (5 MB max).'),
    avatarBadType: tr('Yalnız JPG, PNG və ya WebP qəbul olunur.', 'Допустимы только JPG, PNG или WebP.', 'Only JPG, PNG or WebP are accepted.'),
    avatarFailed: tr('Şəkil yüklənmədi. Yenidən cəhd edin.', 'Не удалось загрузить фото. Попробуйте снова.', 'The photo did not upload. Try again.'),
    uploading: tr('Yüklənir…', 'Загрузка…', 'Uploading…'),

    // Validation
    required: tr('Bu sahə mütləqdir.', 'Обязательное поле.', 'This field is required.'),
    invalidPhone: tr('Telefon nömrəsini düzgün daxil edin (məs. +994 50 123 45 67).', 'Проверьте номер телефона (напр. +994 50 123 45 67).', 'Check the phone number (e.g. +994 50 123 45 67).'),
    invalidEmail: tr('E-poçt ünvanını yoxlayın.', 'Проверьте адрес электронной почты.', 'Check the email address.'),
    code: tr('6 rəqəmli kod', 'Код из 6 цифр', '6-digit code'),

    // Addresses
    addressesIntro: tr('Çatdırılma ünvanlarınızı saxlayın.', 'Сохраняйте адреса доставки.', 'Save your delivery addresses.'),
    addAddress: tr('Ünvan əlavə et', 'Добавить адрес', 'Add address'),
    editAddress: tr('Ünvanı redaktə et', 'Редактировать адрес', 'Edit address'),
    noAddresses: tr('Hələ ünvan əlavə etməmisiniz.', 'Вы ещё не добавили адреса.', 'You have not added any addresses yet.'),
    addressLabel: tr('Ad (məs. Ev, İş)', 'Название (напр. Дом, Работа)', 'Label (e.g. Home, Work)'),
    recipient: tr('Alıcının adı', 'Имя получателя', 'Recipient name'),
    city: tr('Şəhər', 'Город', 'City'),
    region: tr('Rayon', 'Район', 'District'),
    line1: tr('Ünvan', 'Адрес', 'Address'),
    line2: tr('Mənzil, bina (əlavə)', 'Квартира, корпус (доп.)', 'Apartment, building (optional)'),
    postal: tr('Poçt indeksi', 'Почтовый индекс', 'Postal code'),
    addressNotes: tr('Qeyd (əlavə)', 'Примечание (доп.)', 'Note (optional)'),
    makeDefault: tr('Əsas ünvan et', 'Сделать основным', 'Set as default'),
    isDefault: tr('Əsas ünvan', 'Основной адрес', 'Default'),
    delete: tr('Sil', 'Удалить', 'Delete'),
    deleteAddressConfirm: tr('Bu ünvanı silmək istədiyinizə əminsiniz?', 'Удалить этот адрес?', 'Delete this address?'),

    // Security
    securityIntro: tr('Girişi və hesab təhlükəsizliyini idarə edin.', 'Управляйте входом и безопасностью аккаунта.', 'Manage sign-in and account security.'),
    passwordSection: tr('Şifrə', 'Пароль', 'Password'),
    setPassword: tr('Şifrə təyin et', 'Установить пароль', 'Set a password'),
    noPasswordYet: tr('Şifrə təyin edilməyib. Siz e-poçt kodu və ya Google ilə daxil olursunuz.', 'Пароль не установлен. Вы входите по коду или через Google.', 'No password set. You sign in with an email code or Google.'),
    currentPassword: tr('Cari şifrə', 'Текущий пароль', 'Current password'),
    newPassword: tr('Yeni şifrə · ən azı 10 simvol', 'Новый пароль · от 10 символов', 'New password · 10 characters or more'),
    confirmPassword: tr('Yeni şifrəni təsdiqlə', 'Повторите новый пароль', 'Confirm new password'),
    passwordMismatch: tr('Şifrələr uyğun gəlmir.', 'Пароли не совпадают.', 'The passwords do not match.'),
    passwordWeak: tr('Şifrə ən azı 10 simvol olmalıdır.', 'Пароль должен быть не короче 10 символов.', 'The password must be at least 10 characters.'),
    passwordSaved: tr('Şifrəniz yeniləndi.', 'Пароль обновлён.', 'Your password was updated.'),
    wrongCurrent: tr('Cari şifrə yanlışdır.', 'Текущий пароль неверный.', 'Your current password is wrong.'),

    emailSection: tr('E-poçt ünvanı', 'Эл. почта', 'Email address'),
    changeEmail: tr('E-poçtu dəyiş', 'Изменить почту', 'Change email'),
    newEmail: tr('Yeni e-poçt ünvanı', 'Новый адрес эл. почты', 'New email address'),
    emailPending: tr('Təsdiq gözlənilir', 'Ожидает подтверждения', 'Pending confirmation'),
    emailPendingBody: tr('yeni ünvanına təsdiq kodu göndərildi.', 'на новый адрес отправлен код подтверждения.', 'a confirmation code was sent to the new address.'),
    confirmEmail: tr('Yeni e-poçtu təsdiqlə', 'Подтвердить новую почту', 'Confirm new email'),
    cancelChange: tr('Dəyişikliyi ləğv et', 'Отменить изменение', 'Cancel change'),
    emailInUse: tr('Bu e-poçt artıq istifadə olunur.', 'Эта почта уже используется.', 'That email is already in use.'),
    emailChanged: tr('E-poçt ünvanınız yeniləndi.', 'Ваш адрес почты обновлён.', 'Your email was updated.'),
    googleEmailNote: tr('Bu hesab Google ilə bağlıdır. Google e-poçtunu Irzano dəyişə bilməz.', 'Аккаунт связан с Google. Irzano не может изменить адрес Google.', 'This account is linked to Google. Irzano cannot change a Google email.'),

    sessionsSection: tr('Aktiv seanslar', 'Активные сессии', 'Active sessions'),
    thisDevice: tr('Bu cihaz', 'Это устройство', 'This device'),
    otherDevice: tr('Digər cihaz', 'Другое устройство', 'Other device'),
    signOutOthers: tr('Digər cihazlardan çıx', 'Выйти на других устройствах', 'Sign out other devices'),
    sessionsCleared: tr('Digər seanslar bağlandı.', 'Другие сессии завершены.', 'Other sessions were signed out.'),
    sessionStarted: tr('Başlanğıc', 'Начало', 'Started'),

    dangerSection: tr('Hesabın silinməsi', 'Удаление аккаунта', 'Delete account'),
    deleteAccount: tr('Hesabı sil', 'Удалить аккаунт', 'Delete account'),
    deleteAccountBody: tr('Hesabınız və bütün məlumatlarınız silinəcək. Bu əməliyyat geri qaytarıla bilməz.', 'Ваш аккаунт и все данные будут удалены. Действие необратимо.', 'Your account and all its data will be deleted. This cannot be undone.'),
    deleteConfirmLabel: tr('Təsdiq üçün SİL yazın', 'Для подтверждения введите УДАЛИТЬ', 'Type DELETE to confirm'),
    deleteConfirmWord: tr('SİL', 'УДАЛИТЬ', 'DELETE'),
    accountDeleted: tr('Hesabınız silindi.', 'Ваш аккаунт удалён.', 'Your account was deleted.'),

    // Notifications
    notificationsIntro: tr('Hansı bildirişləri almaq istədiyinizi seçin.', 'Выберите, какие уведомления получать.', 'Choose which notifications you receive.'),
    notifyOrder: tr('Sifariş yenilikləri', 'Обновления заказов', 'Order updates'),
    notifyOrderBody: tr('Sifarişinizin statusu dəyişəndə xəbər verək.', 'Сообщим об изменении статуса заказа.', 'We will let you know when your order status changes.'),
    notifyMarketing: tr('Kampaniya və yeniliklər', 'Акции и новинки', 'Offers and news'),
    notifyMarketingBody: tr('Yeni məhsullar və xüsusi təkliflər haqqında.', 'О новинках и специальных предложениях.', 'About new products and special offers.'),
    prefsSaved: tr('Seçimləriniz yadda saxlandı.', 'Настройки сохранены.', 'Your preferences were saved.'),

    unavailable: tr('Əməliyyat alınmadı. Yenidən cəhd edin.', 'Операция не выполнена. Попробуйте снова.', 'Something went wrong. Please try again.'),
  };
}
