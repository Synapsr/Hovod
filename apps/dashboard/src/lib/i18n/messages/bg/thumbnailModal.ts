import type { Messages } from '../../types.js';

const thumbnailModal: Messages<'thumbnailModal'> = {
  title: 'Миниатюра',
  description: 'Качете собствено изображение или върнете автоматично генерирания кадър.',
  custom: 'Собствена',
  auto: 'Автоматична',
  none: 'Все още няма миниатюра',
  newBadge: 'Нова',
  dropHint: 'Пуснете изображение или кликнете за избор',
  formats: 'JPG, PNG или WebP · макс. 10 MB',
  setThumbnail: 'Задаване като миниатюра',
  resetToAuto: 'Връщане към автоматична',
  errorType: 'Неподдържан формат — използвайте JPG, PNG или WebP.',
  errorSize: 'Изображението е твърде голямо (макс. 10 MB).',
  errorUpload: 'Неуспешно обновяване на миниатюрата.',
};

export default thumbnailModal;
