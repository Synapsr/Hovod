import type { Messages } from '../../types.js';

const comments: Messages<'comments'> = {
  title: 'Σχόλια',
  count_one: '{count} σχόλιο',
  count_other: '{count} σχόλια',
  sort: 'Ταξινόμηση σχολίων',
  sortNewest: 'Νεότερα πρώτα',
  sortOldest: 'Παλαιότερα πρώτα',
  sortTimeline: 'Κατά χρονική θέση στο βίντεο',
  placeholder: 'Προσθήκη σχολίου…',
  send: 'Αποστολή σχολίου',
  attachTime: 'Προσθήκη χρονικής ένδειξης {time}',
  detachTime: 'Αφαίρεση χρονικής ένδειξης {time}',
  seekTo: 'Αναπαραγωγή από {time}',
  commentingAs: 'Σχολιάζετε ως {name}',
  changeIdentity: 'Αλλαγή',
  empty: 'Δεν υπάρχουν ακόμα σχόλια',
  emptyHint: 'Ξεκινήστε τη συζήτηση. Το σχόλιό σας μπορεί να παραπέμπει σε σημείο του βίντεο.',
  loadFailed: 'Αδυναμία φόρτωσης σχολίων',
  sendFailed: 'Το σχόλιό σας δεν στάλθηκε. Το κείμενό σας παραμένει εδώ.',
  sent: 'Το σχόλιο δημοσιεύτηκε',
  shortcutHint: 'Ctrl + Enter για αποστολή',
  name: 'Όνομα',
  email: 'Email',
  invalidEmail: 'Εισαγάγετε έγκυρη διεύθυνση email.',
  markers_one: '{count} σχόλιο εδώ',
  markers_other: '{count} σχόλια εδώ',
  subset: 'Εμφανίζονται τα {shown} πιο πρόσφατα σχόλια από τα {total}. Η ταξινόμηση αφορά μόνο αυτά.',
};

export default comments;
