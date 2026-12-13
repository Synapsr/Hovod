import type { Messages } from '../../types.js';

const thumbnailModal: Messages<'thumbnailModal'> = {
  title: 'Vorschaubild',
  description: 'Lade ein eigenes Bild hoch oder setze es auf das automatisch erzeugte zurück.',
  custom: 'Eigenes',
  auto: 'Automatisch',
  none: 'Noch kein Vorschaubild',
  newBadge: 'Neu',
  dropHint: 'Bild ablegen oder zum Auswählen klicken',
  formats: 'JPG, PNG oder WebP · max. 10 MB',
  setThumbnail: 'Als Vorschaubild festlegen',
  uploading: 'Wird hochgeladen...',
  resetToAuto: 'Zurücksetzen',
  resetting: 'Wird zurückgesetzt...',
  errorType: 'Format nicht unterstützt — nutze JPG, PNG oder WebP.',
  errorSize: 'Bild ist zu groß (max. 10 MB).',
  errorUpload: 'Vorschaubild konnte nicht aktualisiert werden.',
};

export default thumbnailModal;
