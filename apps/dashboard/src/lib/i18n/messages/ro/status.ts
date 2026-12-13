import type { Messages } from '../../types.js';

const status: Messages<'status'> = {
  created: 'Creat',
  uploaded: 'Încărcat',
  queued: 'În coadă',
  processing: 'În procesare',
  ready: 'Gata',
  error: 'Eroare',
  deleted: 'Șters',
};

export default status;
