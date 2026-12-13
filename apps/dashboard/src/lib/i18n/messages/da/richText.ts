import type { Messages } from '../../types.js';

const richText: Messages<'richText'> = {
  bold: 'Fed',
  italic: 'Kursiv',
  bulletList: 'Punktopstilling',
  numberedList: 'Nummereret liste',
  link: 'Link',
  placeholder: 'Tilføj en beskrivelse...',
  formatting: 'Formatering',
  linkAddress: 'Linkadresse',
  applyLink: 'Anvend',
  removeLink: 'Fjern link',
  invalidLink: 'Angiv en webadresse (https://…) eller et e-maillink (mailto:…).',
  charactersLeft: {
    one: '{count} tegn tilbage',
    other: '{count} tegn tilbage',
  },
};

export default richText;
