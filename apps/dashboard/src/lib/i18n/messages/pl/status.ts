import type { Messages } from '../../types.js';

const status: Messages<'status'> = {
  created: 'Utworzony',
  uploaded: 'Przesłany',
  queued: 'W kolejce',
  processing: 'Przetwarzany',
  ready: 'Gotowy',
  error: 'Błąd',
  deleted: 'Usunięty',
};

export default status;
