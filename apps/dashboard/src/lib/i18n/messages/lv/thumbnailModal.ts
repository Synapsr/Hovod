import type { Messages } from '../../types.js';

const thumbnailModal: Messages<'thumbnailModal'> = {
  title: 'Sīktēls',
  description: 'Augšupielādējiet savu attēlu vai atjaunojiet automātiski izveidoto kadru.',
  custom: 'Pielāgots',
  auto: 'Automātiski izveidots',
  none: 'Vēl nav sīktēla',
  newBadge: 'Jauns',
  dropHint: 'Ievelciet attēlu vai noklikšķiniet, lai izvēlētos',
  formats: 'JPG, PNG vai WebP · līdz 10 MB',
  setThumbnail: 'Iestatīt kā sīktēlu',
  resetToAuto: 'Atjaunot automātisko',
  errorType: 'Neatbalstīts formāts. Izmantojiet JPG, PNG vai WebP.',
  errorSize: 'Attēls ir pārāk liels (līdz 10 MB).',
  errorUpload: 'Neizdevās atjaunināt sīktēlu.',
};

export default thumbnailModal;
