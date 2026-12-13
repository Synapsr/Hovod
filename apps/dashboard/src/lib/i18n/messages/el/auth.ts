import type { Messages } from '../../types.js';

const auth: Messages<'auth'> = {
  signIn: 'Σύνδεση',
  signUp: 'Εγγραφή',
  createAccount: 'Δημιουργία λογαριασμού',
  createYourAccount: 'Δημιουργήστε τον λογαριασμό σας',
  signingIn: 'Σύνδεση...',
  creatingAccount: 'Δημιουργία λογαριασμού...',
  enterCredentials: 'Εισαγάγετε τα στοιχεία σύνδεσής σας για να συνεχίσετε',
  startManaging: 'Ξεκινήστε τη διαχείριση των βίντεό σας',
  name: 'Όνομα',
  yourName: 'Το όνομά σας',
  email: 'Email',
  emailPlaceholder: 'you@example.com',
  password: 'Κωδικός πρόσβασης',
  yourPassword: 'Ο κωδικός σας',
  minChars: 'Τουλάχιστον 8 χαρακτήρες',
  noAccount: 'Δεν έχετε λογαριασμό;',
  haveAccount: 'Έχετε ήδη λογαριασμό;',
  orgName: 'Όνομα οργανισμού',
  orgNamePlaceholder: 'Acme Inc.',
  signupCloudSubtitle: 'Δημιουργήστε λογαριασμό και επιλέξτε πρόγραμμα. Θα μεταφερθείτε στον πάροχο πληρωμών για να ολοκληρώσετε τη διαδικασία.',
  continueToPayment: 'Συνέχεια στην πληρωμή',
  redirectingToPayment: 'Μετάβαση στην πληρωμή...',
  forgotPassword: 'Ξεχάσατε τον κωδικό σας;',
};

export default auth;
