import type { Messages } from '../../types.js';

const status: Messages<'status'> = {
  created: 'Stvoreno',
  uploaded: 'Preneseno',
  queued: 'Na čekanju',
  processing: 'U obradi',
  ready: 'Spremno',
  error: 'Pogreška',
  deleted: 'Izbrisano',
};

export default status;
