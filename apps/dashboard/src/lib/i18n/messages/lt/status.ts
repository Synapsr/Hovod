import type { Messages } from '../../types.js';

const status: Messages<'status'> = {
  created: 'Sukurta',
  uploaded: 'Įkelta',
  queued: 'Eilėje',
  processing: 'Apdorojama',
  ready: 'Paruošta',
  error: 'Klaida',
  deleted: 'Ištrinta',
};

export default status;
