import type { Messages } from '../../types.js';

const comments: Messages<'comments'> = {
  title: 'Σχόλια',
  count: {
    one: '{count} σχόλιο',
    other: '{count} σχόλια',
  },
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
  markers: {
    one: '{count} σχόλιο εδώ',
    other: '{count} σχόλια εδώ',
  },
  subset: {
    one: 'Εμφανίζονται τα {shown} πιο πρόσφατα σχόλια από σύνολο {count}. Η ταξινόμηση αφορά μόνο αυτά.',
    other: 'Εμφανίζονται τα {shown} πιο πρόσφατα σχόλια από τα {count}. Η ταξινόμηση αφορά μόνο αυτά.',
  },
};

export default comments;
