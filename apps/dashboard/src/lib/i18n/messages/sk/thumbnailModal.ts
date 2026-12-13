import type { Messages } from '../../types.js';

const thumbnailModal: Messages<'thumbnailModal'> = {
  title: 'Miniatúra',
  description: 'Nahrajte vlastný obrázok alebo sa vráťte k automaticky vygenerovanej snímke.',
  custom: 'Vlastná',
  auto: 'Automatická',
  none: 'Zatiaľ bez miniatúry',
  newBadge: 'Nová',
  dropHint: 'Presuňte obrázok alebo kliknite pre výber',
  formats: 'JPG, PNG alebo WebP · max. 10 MB',
  setThumbnail: 'Nastaviť ako miniatúru',
  resetToAuto: 'Obnoviť automatickú',
  errorType: 'Nepodporovaný formát — použite JPG, PNG alebo WebP.',
  errorSize: 'Obrázok je príliš veľký (max. 10 MB).',
  errorUpload: 'Miniatúru sa nepodarilo aktualizovať.',
};

export default thumbnailModal;
