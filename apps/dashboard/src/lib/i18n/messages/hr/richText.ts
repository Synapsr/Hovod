import type { Messages } from '../../types.js';

const richText: Messages<'richText'> = {
  bold: 'Podebljano',
  italic: 'Kurziv',
  bulletList: 'Popis s grafičkim oznakama',
  numberedList: 'Numerirani popis',
  link: 'Poveznica',
  placeholder: 'Dodajte opis...',
  formatting: 'Oblikovanje',
  linkAddress: 'Adresa poveznice',
  applyLink: 'Primijeni',
  removeLink: 'Ukloni poveznicu',
  invalidLink: 'Unesite web adresu (https://…) ili poveznicu e-pošte (mailto:…).',
  charactersLeft: {
    one: 'Preostao je {count} znak',
    few: 'Preostala su {count} znaka',
    other: 'Preostalo je {count} znakova',
  },
};

export default richText;
