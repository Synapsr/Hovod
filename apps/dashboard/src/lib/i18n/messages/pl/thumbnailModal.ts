import type { Messages } from '../../types.js';

const thumbnailModal: Messages<'thumbnailModal'> = {
  title: 'Miniatura',
  description: 'Prześlij własny obraz lub przywróć klatkę wygenerowaną automatycznie.',
  custom: 'Własna',
  auto: 'Automatyczna',
  none: 'Brak miniatury',
  newBadge: 'Nowa',
  dropHint: 'Upuść obraz lub kliknij, aby przeglądać',
  formats: 'JPG, PNG lub WebP · maks. 10 MB',
  setThumbnail: 'Ustaw jako miniaturę',
  resetToAuto: 'Przywróć automatyczną',
  errorType: 'Nieobsługiwany format — użyj JPG, PNG lub WebP.',
  errorSize: 'Obraz jest zbyt duży (maks. 10 MB).',
  errorUpload: 'Nie udało się zaktualizować miniatury.',
};

export default thumbnailModal;
