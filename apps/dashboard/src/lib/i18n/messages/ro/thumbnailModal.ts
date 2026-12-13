import type { Messages } from '../../types.js';

const thumbnailModal: Messages<'thumbnailModal'> = {
  title: 'Miniatură',
  description: 'Încărcați o imagine personalizată sau reveniți la cadrul generat automat.',
  custom: 'Personalizată',
  auto: 'Generată automat',
  none: 'Nicio miniatură încă',
  newBadge: 'Nouă',
  dropHint: 'Plasați o imagine sau faceți clic pentru a alege',
  formats: 'JPG, PNG sau WebP · max. 10 MB',
  setThumbnail: 'Setează ca miniatură',
  resetToAuto: 'Resetează la automată',
  errorType: 'Format neacceptat — folosiți JPG, PNG sau WebP.',
  errorSize: 'Imaginea este prea mare (max. 10 MB).',
  errorUpload: 'Miniatura nu a putut fi actualizată.',
};

export default thumbnailModal;
