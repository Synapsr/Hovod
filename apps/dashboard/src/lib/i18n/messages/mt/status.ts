import type { Messages } from '../../types.js';

const status: Messages<'status'> = {
  created: 'Maħluq',
  uploaded: 'Imtella’',
  queued: 'Fil-kju',
  processing: 'Qed jiġi pproċessat',
  ready: 'Lest',
  error: 'Żball',
  deleted: 'Imħassar',
};

export default status;
