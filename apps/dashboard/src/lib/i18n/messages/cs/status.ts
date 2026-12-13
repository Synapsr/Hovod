import type { Messages } from '../../types.js';

const status: Messages<'status'> = {
  created: 'Vytvořeno',
  uploaded: 'Nahráno',
  queued: 'Ve frontě',
  processing: 'Zpracovává se',
  ready: 'Připraveno',
  error: 'Chyba',
  deleted: 'Smazáno',
};

export default status;
