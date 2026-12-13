import type { Messages } from '../../types.js';

const richText: Messages<'richText'> = {
  bold: 'Grassetto',
  italic: 'Corsivo',
  bulletList: 'Elenco puntato',
  numberedList: 'Elenco numerato',
  link: 'Link',
  placeholder: 'Aggiungi una descrizione...',
  formatting: 'Formattazione',
  linkAddress: 'Indirizzo del link',
  applyLink: 'Applica',
  removeLink: 'Rimuovi link',
  invalidLink: 'Inserisci un indirizzo web (https://…) o un link email (mailto:…).',
  charactersLeft: {
    one: '{count} carattere rimanente',
    other: '{count} caratteri rimanenti',
  },
};

export default richText;
