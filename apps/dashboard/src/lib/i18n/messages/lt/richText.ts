import type { Messages } from '../../types.js';

const richText: Messages<'richText'> = {
  bold: 'Pusjuodis',
  italic: 'Kursyvas',
  bulletList: 'Ženklintas sąrašas',
  numberedList: 'Numeruotas sąrašas',
  link: 'Nuoroda',
  placeholder: 'Pridėti aprašą...',
  formatting: 'Formatavimas',
  linkAddress: 'Nuorodos adresas',
  applyLink: 'Taikyti',
  removeLink: 'Pašalinti nuorodą',
  invalidLink: 'Įveskite žiniatinklio adresą (https://…) arba el. pašto nuorodą (mailto:…).',
  charactersLeft: 'Liko ženklų: {count}',
};

export default richText;
