import type { Messages } from '../../types.js';

const richText: Messages<'richText'> = {
  bold: 'Treknraksts',
  italic: 'Slīpraksts',
  bulletList: 'Saraksts ar aizzīmēm',
  numberedList: 'Numurēts saraksts',
  link: 'Saite',
  placeholder: 'Pievienot aprakstu...',
  formatting: 'Formatēšana',
  linkAddress: 'Saites adrese',
  applyLink: 'Lietot',
  removeLink: 'Noņemt saiti',
  invalidLink: 'Ievadiet tīmekļa adresi (https://…) vai e-pasta saiti (mailto:…).',
  charactersLeft: {
    zero: 'Atlikušo rakstzīmju skaits: {count}',
    one: 'Atlikusi {count} rakstzīme',
    other: 'Atlikušas {count} rakstzīmes',
  },
};

export default richText;
