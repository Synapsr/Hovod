import type { Messages } from '../../types.js';

const thumbnailModal: Messages<'thumbnailModal'> = {
  title: 'Bélyegkép',
  description: 'Töltsön fel saját képet, vagy állítsa vissza az automatikus képkockát.',
  custom: 'Egyéni',
  auto: 'Automatikusan létrehozva',
  none: 'Még nincs bélyegkép',
  newBadge: 'Új',
  dropHint: 'Húzzon ide egy képet, vagy kattintson a tallózáshoz',
  formats: 'JPG, PNG vagy WebP · max. 10 MB',
  setThumbnail: 'Beállítás bélyegképként',
  resetToAuto: 'Automatikus visszaállítása',
  errorType: 'Nem támogatott formátum. Használjon JPG, PNG vagy WebP képet.',
  errorSize: 'A kép túl nagy (max. 10 MB).',
  errorUpload: 'Nem sikerült frissíteni a bélyegképet.',
};

export default thumbnailModal;
