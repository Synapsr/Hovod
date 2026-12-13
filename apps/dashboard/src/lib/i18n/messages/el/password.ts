import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Επαναφορά κωδικού',
  forgotBody: 'Εισαγάγετε το email σας και θα σας στείλουμε σύνδεσμο επαναφοράς.',
  sendLink: 'Αποστολή συνδέσμου επαναφοράς',
  sending: 'Αποστολή...',
  sentTitle: 'Ελέγξτε τα εισερχόμενα',
  sentBody: 'Αν υπάρχει λογαριασμός για {email}, θα λάβετε σύνδεσμο επαναφοράς.',
  noEmailTitle: 'Δεν έχει ρυθμιστεί email στον διακομιστή',
  noEmailHint: 'Ο διαχειριστής μπορεί να εμφανίσει σύνδεσμο επαναφοράς μίας χρήσης στον διακομιστή με την εντολή: node apps/api/dist/cli.js reset-password <email>',
  resetTitle: 'Επιλέξτε νέο κωδικό',
  newPassword: 'Νέος κωδικός',
  confirmPassword: 'Επιβεβαίωση κωδικού',
  mismatch: 'Οι κωδικοί δεν ταιριάζουν.',
  updateCta: 'Αλλαγή κωδικού',
  updating: 'Ενημέρωση...',
  doneTitle: 'Ο κωδικός άλλαξε',
  doneBody: 'Μπορείτε να συνδεθείτε με τον νέο κωδικό.',
  invalidToken: 'Ο σύνδεσμος επαναφοράς είναι άκυρος ή έχει λήξει.',
  backToSignIn: 'Επιστροφή στη σύνδεση',
};

export default password;
