import type { Messages } from '../../types.js';

const status: Messages<'status'> = {
  created: 'Oprettet',
  uploaded: 'Uploadet',
  queued: 'I kø',
  processing: 'Behandles',
  ready: 'Klar',
  error: 'Fejl',
  deleted: 'Slettet',
};

export default status;
