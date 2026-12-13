import type { Messages } from '../../types.js';

const status: Messages<'status'> = {
  created: 'Erstellt',
  uploaded: 'Hochgeladen',
  queued: 'Warteschlange',
  processing: 'Verarbeitung',
  ready: 'Bereit',
  error: 'Fehler',
  deleted: 'Gelöscht',
};

export default status;
