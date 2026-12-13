import type { Messages } from '../../types.js';

const thumbnailModal: Messages<'thumbnailModal'> = {
  title: 'Miniaturebillede',
  description: 'Upload et brugerdefineret billede, eller vend tilbage til det automatisk genererede billede.',
  custom: 'Brugerdefineret',
  auto: 'Automatisk genereret',
  none: 'Intet miniaturebillede endnu',
  newBadge: 'Ny',
  dropHint: 'Slip et billede, eller klik for at gennemse',
  formats: 'JPG, PNG eller WebP · maks. 10 MB',
  setThumbnail: 'Brug som miniaturebillede',
  resetToAuto: 'Nulstil til automatisk',
  errorType: 'Formatet understøttes ikke – brug JPG, PNG eller WebP.',
  errorSize: 'Billedet er for stort (maks. 10 MB).',
  errorUpload: 'Miniaturebilledet kunne ikke opdateres.',
};

export default thumbnailModal;
