import type { Messages } from '../../types.js';

const thumbnailModal: Messages<'thumbnailModal'> = {
  title: 'Pikkukuva',
  description: 'Lähetä oma kuva tai palaa automaattisesti luotuun ruutuun.',
  custom: 'Oma',
  auto: 'Automaattisesti luotu',
  none: 'Ei vielä pikkukuvaa',
  newBadge: 'Uusi',
  dropHint: 'Pudota kuva tähän tai selaa napsauttamalla',
  formats: 'JPG, PNG tai WebP · enintään 10 Mt',
  setThumbnail: 'Aseta pikkukuvaksi',
  resetToAuto: 'Palauta automaattinen',
  errorType: 'Muotoa ei tueta – käytä JPG-, PNG- tai WebP-muotoa.',
  errorSize: 'Kuva on liian suuri (enintään 10 Mt).',
  errorUpload: 'Pikkukuvaa ei voitu päivittää.',
};

export default thumbnailModal;
