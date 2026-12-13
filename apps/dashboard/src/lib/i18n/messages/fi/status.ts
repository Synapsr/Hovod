import type { Messages } from '../../types.js';

const status: Messages<'status'> = {
  created: 'Luotu',
  uploaded: 'Lähetetty',
  queued: 'Jonossa',
  processing: 'Käsitellään',
  ready: 'Valmis',
  error: 'Virhe',
  deleted: 'Poistettu',
};

export default status;
