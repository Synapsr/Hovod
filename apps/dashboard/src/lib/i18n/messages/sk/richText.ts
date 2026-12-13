import type { Messages } from '../../types.js';

const richText: Messages<'richText'> = {
  bold: 'Tučné',
  italic: 'Kurzíva',
  bulletList: 'Odrážkový zoznam',
  numberedList: 'Číslovaný zoznam',
  link: 'Odkaz',
  placeholder: 'Pridať popis...',
  formatting: 'Formátovanie',
  linkAddress: 'Adresa odkazu',
  applyLink: 'Použiť',
  removeLink: 'Odobrať odkaz',
  invalidLink: 'Zadajte webovú adresu (https://…) alebo e-mailový odkaz (mailto:…).',
  charactersLeft: {
    one: 'Zostáva {count} znak',
    few: 'Zostávajú {count} znaky',
    other: 'Zostáva {count} znakov',
  },
};

export default richText;
