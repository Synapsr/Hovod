import type { Messages } from '../../types.js';

const status: Messages<'status'> = {
  created: 'Aangemaakt',
  uploaded: 'Geüpload',
  queued: 'In de wachtrij',
  processing: 'Wordt verwerkt',
  ready: 'Klaar',
  error: 'Fout',
  deleted: 'Verwijderd',
};

export default status;
