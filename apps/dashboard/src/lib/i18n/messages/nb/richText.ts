import type { Messages } from '../../types.js';

const richText: Messages<'richText'> = {
  bold: 'Fet',
  italic: 'Kursiv',
  bulletList: 'Punktliste',
  numberedList: 'Nummerert liste',
  link: 'Lenke',
  placeholder: 'Legg til en beskrivelse...',
  formatting: 'Formatering',
  linkAddress: 'Lenkeadresse',
  applyLink: 'Bruk',
  removeLink: 'Fjern lenke',
  invalidLink: 'Skriv inn en nettadresse (https://…) eller en e-postlenke (mailto:…).',
  charactersLeft: {
    one: '{count} tegn igjen',
    other: '{count} tegn igjen',
  },
};

export default richText;
