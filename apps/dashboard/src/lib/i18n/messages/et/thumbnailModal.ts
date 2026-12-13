import type { Messages } from '../../types.js';

const thumbnailModal: Messages<'thumbnailModal'> = {
  title: 'Pisipilt',
  description: 'Laadi üles oma pilt või taasta automaatselt loodud kaader.',
  custom: 'Kohandatud',
  auto: 'Automaatselt loodud',
  none: 'Pisipilti veel pole',
  newBadge: 'Uus',
  dropHint: 'Lohista pilt siia või klõpsa valimiseks',
  formats: 'JPG, PNG või WebP · kuni 10 MB',
  setThumbnail: 'Määra pisipildiks',
  resetToAuto: 'Taasta automaatne valik',
  errorType: 'Vorming pole toetatud. Kasuta JPG-, PNG- või WebP-pilti.',
  errorSize: 'Pilt on liiga suur (kuni 10 MB).',
  errorUpload: 'Pisipilti ei saanud uuendada.',
};

export default thumbnailModal;
