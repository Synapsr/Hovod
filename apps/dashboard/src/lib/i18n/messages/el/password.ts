import type { Messages } from '../../types.js';

const password: Messages<'password'> = {
  forgotTitle: 'Επαναφορά κωδικού',
  forgotBody: 'Εισαγάγετε το email σας και θα σας στείλουμε σύνδεσμο επαναφοράς.',
  sendLink: 'Αποστολή συνδέσμου επαναφοράς',
  sending: 'Αποστολή...',
  sentTitle: 'Ελέγξτε τα εισερχόμενα',
  sentBody: 'Αν υπάρχει λογαριασμός για {email}, θα λάβετε σύνδεσμο επαναφοράς.',
  noEmailTitle: 'Δεν έχει ρυθμιστεί email στον διακομιστή',
  noEmailHint: 'Η εντολή εμφανίζει σύνδεσμο μίας χρήσης που ισχύει για μία ώρα. Εκτελείτε το Hovod από τον πηγαίο κώδικα; Χρησιμοποιήστε node apps/api/dist/cli.js reset-password <email>.',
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
  noEmailBody: 'Αυτός ο διακομιστής δεν μπορεί να στείλει email, οπότε τον σύνδεσμο επαναφοράς πρέπει να τον δώσει ο διαχειριστής του, με αυτή την εντολή:',
  noEmailYourEmail: 'Το email σας (συμπληρώνει την εντολή)',
  noEmailCommand: 'Εντολή για τον διαχειριστή του διακομιστή',
  sentHelp: 'Τίποτα μετά από λίγα λεπτά; Ελέγξτε τον φάκελο ανεπιθύμητων ή δοκιμάστε άλλη διεύθυνση.',
  tryAnotherEmail: 'Χρήση άλλου email',
  resetBody: 'Επιλέξτε νέο κωδικό για τον λογαριασμό σας στο Hovod.',
  requestNewLink: 'Αίτηση νέου συνδέσμου',
};

export default password;
