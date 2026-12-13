import type { Messages } from '../../types.js';

const routeError: Messages<'routeError'> = {
  notFoundTitle: 'Η σελίδα δεν βρέθηκε',
  notFoundBody: 'Δεν υπάρχει σελίδα σε αυτή τη διεύθυνση. Ίσως έχει γραφτεί λάθος ή η σελίδα μετακινήθηκε.',
  errorTitle: 'Αδυναμία εμφάνισης σελίδας',
  errorBody: 'Παρουσιάστηκε σφάλμα κατά την εμφάνιση. Επιστρέψτε ή δοκιμάστε ξανά.',
  goBack: 'Πίσω',
  goToVideos: 'Μετάβαση στα βίντεό σας',
  signIn: 'Σύνδεση',
  tryAgain: 'Επανάληψη',
};

export default routeError;
