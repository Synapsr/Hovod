import type { Messages } from '../../types.js';

const thumbnailModal: Messages<'thumbnailModal'> = {
  title: 'Miniatura',
  description: 'Nahrajte vlastní obrázek nebo se vraťte k automaticky vygenerovanému snímku.',
  custom: 'Vlastní',
  auto: 'Automatická',
  none: 'Zatím bez miniatury',
  newBadge: 'Nová',
  dropHint: 'Přetáhněte obrázek nebo klikněte pro výběr',
  formats: 'JPG, PNG nebo WebP · max. 10 MB',
  setThumbnail: 'Nastavit jako miniaturu',
  resetToAuto: 'Obnovit automatickou',
  errorType: 'Nepodporovaný formát — použijte JPG, PNG nebo WebP.',
  errorSize: 'Obrázek je příliš velký (max. 10 MB).',
  errorUpload: 'Miniaturu se nepodařilo aktualizovat.',
};

export default thumbnailModal;
