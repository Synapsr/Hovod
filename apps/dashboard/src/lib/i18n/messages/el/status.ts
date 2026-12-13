import type { Messages } from '../../types.js';

const status: Messages<'status'> = {
  created: 'Δημιουργήθηκε',
  uploaded: 'Μεταφορτώθηκε',
  queued: 'Στην ουρά',
  processing: 'Επεξεργασία',
  ready: 'Έτοιμο',
  error: 'Σφάλμα',
  deleted: 'Διαγράφηκε',
};

export default status;
