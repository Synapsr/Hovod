import type { Messages } from '../../types.js';

const status: Messages<'status'> = {
  created: 'Opprettet',
  uploaded: 'Lastet opp',
  queued: 'I kø',
  processing: 'Behandles',
  ready: 'Klar',
  error: 'Feil',
  deleted: 'Slettet',
};

export default status;
