import type { Messages } from '../../types.js';

const thumbnailModal: Messages<'thumbnailModal'> = {
  title: 'Minijatura',
  description: 'Prenesite prilagođenu sliku ili se vratite na automatski generirani kadar.',
  custom: 'Prilagođena',
  auto: 'Automatska',
  none: 'Još nema minijature',
  newBadge: 'Nova',
  dropHint: 'Ispustite sliku ili kliknite za odabir',
  formats: 'JPG, PNG ili WebP · maks. 10 MB',
  setThumbnail: 'Postavi kao minijaturu',
  resetToAuto: 'Vrati na automatsku',
  errorType: 'Nepodržan format — koristite JPG, PNG ili WebP.',
  errorSize: 'Slika je prevelika (maks. 10 MB).',
  errorUpload: 'Ažuriranje minijature nije uspjelo.',
};

export default thumbnailModal;
