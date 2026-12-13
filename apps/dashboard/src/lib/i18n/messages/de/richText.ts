import type { Messages } from '../../types.js';

const richText: Messages<'richText'> = {
  bold: 'Fett',
  italic: 'Kursiv',
  bulletList: 'Aufzählung',
  numberedList: 'Nummerierte Liste',
  link: 'Link',
  placeholder: 'Beschreibung hinzufügen...',
  formatting: 'Formatierung',
  linkAddress: 'Linkadresse',
  applyLink: 'Übernehmen',
  removeLink: 'Link entfernen',
  invalidLink: 'Geben Sie eine Webadresse (https://…) oder einen E-Mail-Link (mailto:…) ein.',
  charactersLeft: {
    one: 'Noch {count} Zeichen',
    other: 'Noch {count} Zeichen',
  },
};

export default richText;
