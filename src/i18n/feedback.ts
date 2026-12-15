const messages = {
  archive: ['Satışdan çıxar','Снять с продажи','Remove from sale'],
  archived: ['Məhsul satışdan çıxarıldı','Товар снят с продажи','Removed from sale'],
  close: ['Bildirişi bağla','Закрыть уведомление','Dismiss notification'],
  login: ['Hesaba daxil oldunuz','Вы вошли в аккаунт','Signed in'],
  register: ['Hesab yaradıldı','Аккаунт создан','Account created'],
  logout: ['Hesabdan çıxdınız','Вы вышли из аккаунта','Signed out'],
  review: ['Rəyiniz saxlanıldı','Отзыв сохранён','Review saved'],
  denied: ['Rəyi saxlamaq mümkün olmadı','Не удалось сохранить отзыв','Could not save review'],
  invalid: ['İşarələnən xanaları yoxlayın','Проверьте отмеченные поля','Check the highlighted fields'],
  failed: ['Əməliyyat alınmadı. Yenidən cəhd edin.','Не удалось выполнить действие. Повторите попытку.','Action failed. Please try again.'],
  offline: ['İnternet bağlantısını yoxlayın','Проверьте подключение к интернету','Check your internet connection'],
  created: ['Məhsul yaradıldı','Товар создан','Product created'],
  uploaded: ['Media yükləndi','Файл загружен','Media uploaded'],
  removed: ['Media silindi','Файл удалён','Media removed'],
  manifest: ['CSV faylı hazırdır','Файл CSV готов','CSV download ready'],
  limit: ['Bir qədər sonra yenidən cəhd edin','Повторите попытку позже','Please try again later'],
} as const;
export type Feedback = keyof typeof messages;
export function feedback(key: Feedback, lang = document.documentElement.lang) {
  return messages[key][lang.startsWith('ru') ? 1 : lang.startsWith('en') ? 2 : 0];
}
