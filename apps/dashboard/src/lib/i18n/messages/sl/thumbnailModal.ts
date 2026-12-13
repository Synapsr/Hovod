import type { Messages } from '../../types.js';

const thumbnailModal: Messages<'thumbnailModal'> = {
  title: 'Sličica',
  description: 'Naložite sliko po meri ali se vrnite na samodejno ustvarjeno sličico.',
  custom: 'Po meri',
  auto: 'Samodejna',
  none: 'Še brez sličice',
  newBadge: 'Nova',
  dropHint: 'Spustite sliko ali kliknite za izbiro',
  formats: 'JPG, PNG ali WebP · najv. 10 MB',
  setThumbnail: 'Nastavi kot sličico',
  resetToAuto: 'Ponastavi na samodejno',
  errorType: 'Nepodprta oblika — uporabite JPG, PNG ali WebP.',
  errorSize: 'Slika je prevelika (najv. 10 MB).',
  errorUpload: 'Sličice ni bilo mogoče posodobiti.',
};

export default thumbnailModal;
