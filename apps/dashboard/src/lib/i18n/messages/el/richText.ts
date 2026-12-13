import type { Messages } from '../../types.js';

const richText: Messages<'richText'> = {
  bold: 'Έντονα',
  italic: 'Πλάγια',
  bulletList: 'Λίστα με κουκκίδες',
  numberedList: 'Αριθμημένη λίστα',
  link: 'Σύνδεσμος',
  placeholder: 'Προσθήκη περιγραφής...',
  formatting: 'Μορφοποίηση',
  linkAddress: 'Διεύθυνση συνδέσμου',
  applyLink: 'Εφαρμογή',
  removeLink: 'Αφαίρεση συνδέσμου',
  invalidLink: 'Εισαγάγετε διεύθυνση ιστού (https://…) ή σύνδεσμο email (mailto:…).',
  charactersLeft: 'Χαρακτήρες που απομένουν: {count}',
};

export default richText;
