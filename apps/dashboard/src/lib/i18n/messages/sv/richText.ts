import type { Messages } from '../../types.js';

const richText: Messages<'richText'> = {
  bold: 'Fetstil',
  italic: 'Kursiv',
  bulletList: 'Punktlista',
  numberedList: 'Numrerad lista',
  link: 'Länk',
  placeholder: 'Lägg till en beskrivning...',
  formatting: 'Formatering',
  linkAddress: 'Länkadress',
  applyLink: 'Använd',
  removeLink: 'Ta bort länk',
  invalidLink: 'Ange en webbadress (https://…) eller en e-postlänk (mailto:…).',
  charactersLeft: {
    one: '{count} tecken kvar',
    other: '{count} tecken kvar',
  },
};

export default richText;
