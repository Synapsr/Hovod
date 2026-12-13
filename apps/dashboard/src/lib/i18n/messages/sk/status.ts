import type { Messages } from '../../types.js';

const status: Messages<'status'> = {
  created: 'Vytvorené',
  uploaded: 'Nahrané',
  queued: 'Vo fronte',
  processing: 'Spracováva sa',
  ready: 'Pripravené',
  error: 'Chyba',
  deleted: 'Odstránené',
};

export default status;
