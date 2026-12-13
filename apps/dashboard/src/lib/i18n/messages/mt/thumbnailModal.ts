import type { Messages } from '../../types.js';

const thumbnailModal: Messages<'thumbnailModal'> = {
  title: 'Minjatura',
  description: 'Tella’ stampa personalizzata jew erġa’ uża l-kwadru ġġenerat awtomatikament.',
  custom: 'Personalizzata',
  auto: 'Ġġenerata awtomatikament',
  none: 'Għad m’hemmx minjatura',
  newBadge: 'Ġdida',
  dropHint: 'Kaxkar stampa hawn jew agħfas biex tagħżel',
  formats: 'JPG, PNG jew WebP · sa 10 MB',
  setThumbnail: 'Issettja bħala minjatura',
  resetToAuto: 'Erġa’ uża l-għażla awtomatika',
  errorType: 'Format mhux appoġġjat. Uża JPG, PNG jew WebP.',
  errorSize: 'L-istampa kbira wisq (sa 10 MB).',
  errorUpload: 'Il-minjatura ma setgħetx tiġi aġġornata.',
};

export default thumbnailModal;
