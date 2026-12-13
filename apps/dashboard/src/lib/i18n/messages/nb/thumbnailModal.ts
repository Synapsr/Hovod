import type { Messages } from '../../types.js';

const thumbnailModal: Messages<'thumbnailModal'> = {
  title: 'Miniatyrbilde',
  description: 'Last opp et eget bilde, eller gå tilbake til den automatisk lagde rammen.',
  custom: 'Egendefinert',
  auto: 'Automatisk lagd',
  none: 'Ingen miniatyrbilde ennå',
  newBadge: 'Ny',
  dropHint: 'Slipp et bilde, eller klikk for å bla gjennom',
  formats: 'JPG, PNG eller WebP · maks. 10 MB',
  setThumbnail: 'Bruk som miniatyrbilde',
  resetToAuto: 'Tilbakestill til automatisk',
  errorType: 'Formatet støttes ikke – bruk JPG, PNG eller WebP.',
  errorSize: 'Bildet er for stort (maks. 10 MB).',
  errorUpload: 'Kunne ikke oppdatere miniatyrbildet.',
};

export default thumbnailModal;
