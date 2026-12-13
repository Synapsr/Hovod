import type { Messages } from '../../types.js';

const thumbnailModal: Messages<'thumbnailModal'> = {
  title: 'Vorschaubild',
  description: 'Laden Sie ein eigenes Bild hoch oder setzen Sie es auf das automatisch erzeugte zurück.',
  custom: 'Eigenes',
  auto: 'Automatisch',
  none: 'Noch kein Vorschaubild',
  newBadge: 'Neu',
  dropHint: 'Bild ablegen oder zum Auswählen klicken',
  formats: 'JPG, PNG oder WebP · max. 10 MB',
  setThumbnail: 'Als Vorschaubild festlegen',
  resetToAuto: 'Zurücksetzen',
  errorType: 'Format nicht unterstützt — verwenden Sie JPG, PNG oder WebP.',
  errorSize: 'Bild ist zu groß (max. 10 MB).',
  errorUpload: 'Vorschaubild konnte nicht aktualisiert werden.',
};

export default thumbnailModal;
