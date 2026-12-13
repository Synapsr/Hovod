import type { Messages } from '../../types.js';

const richText: Messages<'richText'> = {
  bold: 'Paks kiri',
  italic: 'Kaldkiri',
  bulletList: 'Täpploend',
  numberedList: 'Nummerdatud loend',
  link: 'Link',
  placeholder: 'Lisa kirjeldus...',
  formatting: 'Vormindus',
  linkAddress: 'Lingi aadress',
  applyLink: 'Rakenda',
  removeLink: 'Eemalda link',
  invalidLink: 'Sisesta veebiaadress (https://…) või e-posti link (mailto:…).',
  charactersLeft: {
    one: 'Jäänud on {count} tähemärk',
    other: 'Jäänud on {count} tähemärki',
  },
};

export default richText;
