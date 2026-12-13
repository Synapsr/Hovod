import type { Messages } from '../../types.js';

const thumbnailModal: Messages<'thumbnailModal'> = {
  title: 'Mionsamhail',
  description: 'Uaslódáil íomhá nó fill ar an bhfráma a gineadh go huathoibríoch.',
  custom: 'Saincheaptha',
  auto: 'Ginte go huathoibríoch',
  none: 'Níl mionsamhail ann fós',
  newBadge: 'Nua',
  dropHint: 'Tarraing íomhá anseo nó cliceáil chun brabhsáil',
  formats: 'JPG, PNG nó WebP · suas le 10 MB',
  setThumbnail: 'Socraigh mar mhionsamhail',
  resetToAuto: 'Fill ar an rogha uathoibríoch',
  errorType: 'Formáid gan tacaíocht. Úsáid JPG, PNG nó WebP.',
  errorSize: 'Tá an íomhá rómhór (suas le 10 MB).',
  errorUpload: 'Níorbh fhéidir an mhionsamhail a nuashonrú.',
};

export default thumbnailModal;
