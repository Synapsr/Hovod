import type { Messages } from '../../types.js';

const status: Messages<'status'> = {
  created: 'Cruthaithe',
  uploaded: 'Uaslódáilte',
  queued: 'Sa scuaine',
  processing: 'Á phróiseáil',
  ready: 'Réidh',
  error: 'Earráid',
  deleted: 'Scriosta',
};

export default status;
