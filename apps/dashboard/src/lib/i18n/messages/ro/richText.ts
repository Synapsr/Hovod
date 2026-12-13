import type { Messages } from '../../types.js';

const richText: Messages<'richText'> = {
  bold: 'Aldin',
  italic: 'Cursiv',
  bulletList: 'Listă cu marcatori',
  numberedList: 'Listă numerotată',
  link: 'Link',
  placeholder: 'Adăugați o descriere...',
  formatting: 'Formatare',
  linkAddress: 'Adresa linkului',
  applyLink: 'Aplică',
  removeLink: 'Elimină linkul',
  invalidLink: 'Introduceți o adresă web (https://…) sau un link de e-mail (mailto:…).',
  charactersLeft: {
    one: '{count} caracter rămas',
    few: '{count} caractere rămase',
    other: '{count} de caractere rămase',
  },
};

export default richText;
