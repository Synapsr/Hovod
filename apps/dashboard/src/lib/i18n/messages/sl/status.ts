import type { Messages } from '../../types.js';

const status: Messages<'status'> = {
  created: 'Ustvarjeno',
  uploaded: 'Naloženo',
  queued: 'V čakalni vrsti',
  processing: 'V obdelavi',
  ready: 'Pripravljeno',
  error: 'Napaka',
  deleted: 'Izbrisano',
};

export default status;
