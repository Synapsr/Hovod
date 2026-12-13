import type { Messages } from '../../types.js';

const status: Messages<'status'> = {
  created: 'Loodud',
  uploaded: 'Üles laaditud',
  queued: 'Järjekorras',
  processing: 'Töötlemisel',
  ready: 'Valmis',
  error: 'Viga',
  deleted: 'Kustutatud',
};

export default status;
