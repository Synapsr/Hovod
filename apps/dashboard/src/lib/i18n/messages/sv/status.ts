import type { Messages } from '../../types.js';

const status: Messages<'status'> = {
  created: 'Skapad',
  uploaded: 'Uppladdad',
  queued: 'I kö',
  processing: 'Bearbetas',
  ready: 'Klar',
  error: 'Fel',
  deleted: 'Raderad',
};

export default status;
