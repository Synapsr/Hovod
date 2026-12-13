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
  passwordHint: 'Το {email} έχει ήδη λογαριασμό Hovod. Εισαγάγετε τον κωδικό του για να συμμετάσχετε.',
  passwordOf: 'Κωδικός για το {email}',
  wrongPassword: 'Λάθος κωδικός για αυτόν τον λογαριασμό.',
  otherAccount: 'Έχετε συνδεθεί ως {current}. Με την αποδοχή, αυτό το πρόγραμμα περιήγησης θα συνδεθεί ως {invited}.',
  loadFailed: 'Δεν ήταν δυνατή η φόρτωση της πρόσκλησης. Ελέγξτε τη σύνδεσή σας και δοκιμάστε ξανά.',
};

export default invite;
