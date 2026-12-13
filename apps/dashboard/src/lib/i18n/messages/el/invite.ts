import type { Messages } from '../../types.js';

const invite: Messages<'invite'> = {
  title: 'Λάβατε πρόσκληση',
  joinOrg: 'Γίνετε μέλος του {org} στο Hovod',
  invitedAs: 'Πρόσκληση για {email}',
  accept: 'Αποδοχή πρόσκλησης',
  accepting: 'Ένταξη...',
  createAccountHint: 'Επιλέξτε όνομα και κωδικό για να δημιουργήσετε λογαριασμό.',
  signInHint: 'Έχετε ήδη λογαριασμό Hovod. Με την αποδοχή θα προστεθεί σε αυτόν ο οργανισμός.',
  invalid: 'Η πρόσκληση είναι άκυρη ή έχει λήξει.',
  loading: 'Φόρτωση πρόσκλησης...',
  failedAccept: 'Αδυναμία αποδοχής πρόσκλησης',
};

export default invite;
