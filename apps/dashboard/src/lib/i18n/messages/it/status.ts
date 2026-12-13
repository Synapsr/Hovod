import type { Messages } from '../../types.js';

const status: Messages<'status'> = {
  created: 'Creato',
  uploaded: 'Caricato',
  queued: 'In coda',
  processing: 'In elaborazione',
  ready: 'Pronto',
  error: 'Errore',
  deleted: 'Eliminato',
};

export default status;
