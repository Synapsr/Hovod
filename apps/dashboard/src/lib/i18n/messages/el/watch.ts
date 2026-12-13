import type { Messages } from '../../types.js';

const watch: Messages<'watch'> = {
  loading: 'Φόρτωση...',
  videoNotFound: 'Το βίντεο δεν βρέθηκε',
  chapters: 'Κεφάλαια',
  transcript: 'Μεταγραφή',
  search: 'Αναζήτηση...',
  noResults: 'Δεν βρέθηκαν αποτελέσματα',
  poweredBy: 'Με την υποστήριξη του',
  by: 'από',
  lightMode: 'Φωτεινή λειτουργία',
  darkMode: 'Σκούρα λειτουργία',
  comments: 'Σχόλια',
  addComment: 'Προσθήκη σχολίου…',
  commentingAt: 'Σχόλιο στο',
  send: 'Αποστολή',
  name: 'Όνομα',
  email: 'Email',
  noComments: 'Δεν υπάρχουν ακόμα σχόλια. Γράψτε το πρώτο!',
  showMore: 'Εμφάνιση περισσότερων',
  showLess: 'Εμφάνιση λιγότερων',
  commentsFailed: 'Αδυναμία φόρτωσης σχολίων',
  commentFailed: 'Το σχόλιό σας δεν στάλθηκε',
};

export default watch;
