import type { Messages } from '../../types.js';

const thumbnailModal: Messages<'thumbnailModal'> = {
  title: 'Miniatyrbild',
  description: 'Ladda upp en egen bild eller återgå till den automatiskt skapade bildrutan.',
  custom: 'Egen',
  auto: 'Automatiskt skapad',
  none: 'Ingen miniatyrbild ännu',
  newBadge: 'Ny',
  dropHint: 'Släpp en bild eller klicka för att bläddra',
  formats: 'JPG, PNG eller WebP · max 10 MB',
  setThumbnail: 'Använd som miniatyrbild',
  resetToAuto: 'Återställ till automatisk',
  errorType: 'Formatet stöds inte – använd JPG, PNG eller WebP.',
  errorSize: 'Bilden är för stor (max 10 MB).',
  errorUpload: 'Det gick inte att uppdatera miniatyrbilden.',
};

export default thumbnailModal;
