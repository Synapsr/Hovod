import type { Messages } from '../../types.js';

const richText: Messages<'richText'> = {
  bold: 'Vet',
  italic: 'Cursief',
  bulletList: 'Lijst met opsommingstekens',
  numberedList: 'Genummerde lijst',
  link: 'Link',
  placeholder: 'Voeg een beschrijving toe...',
  formatting: 'Opmaak',
  linkAddress: 'Linkadres',
  applyLink: 'Toepassen',
  removeLink: 'Link verwijderen',
  invalidLink: 'Voer een webadres (https://…) of een e-maillink (mailto:…) in.',
  charactersLeft: {
    one: 'Nog {count} teken',
    other: 'Nog {count} tekens',
  },
};

export default richText;
