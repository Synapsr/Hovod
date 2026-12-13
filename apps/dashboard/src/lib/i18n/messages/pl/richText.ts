import type { Messages } from '../../types.js';

const richText: Messages<'richText'> = {
  bold: 'Pogrubienie',
  italic: 'Kursywa',
  bulletList: 'Lista punktowana',
  numberedList: 'Lista numerowana',
  link: 'Link',
  placeholder: 'Dodaj opis...',
  formatting: 'Formatowanie',
  linkAddress: 'Adres linku',
  applyLink: 'Zastosuj',
  removeLink: 'Usuń link',
  invalidLink: 'Wpisz adres internetowy (https://…) lub link e-mail (mailto:…).',
  charactersLeft: {
    one: 'Pozostał {count} znak',
    few: 'Pozostały {count} znaki',
    many: 'Pozostało {count} znaków',
    other: 'Pozostało {count} znaku',
  },
};

export default richText;
