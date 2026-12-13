import type { Messages } from '../../types.js';

const status: Messages<'status'> = {
  created: 'Létrehozva',
  uploaded: 'Feltöltve',
  queued: 'Sorban áll',
  processing: 'Feldolgozás',
  ready: 'Kész',
  error: 'Hiba',
  deleted: 'Törölve',
};

export default status;
