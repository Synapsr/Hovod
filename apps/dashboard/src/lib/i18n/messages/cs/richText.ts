import type { Messages } from '../../types.js';

const richText: Messages<'richText'> = {
  bold: 'Tučné',
  italic: 'Kurzíva',
  bulletList: 'Odrážkový seznam',
  numberedList: 'Číslovaný seznam',
  link: 'Odkaz',
  placeholder: 'Přidat popis...',
  formatting: 'Formátování',
  linkAddress: 'Adresa odkazu',
  applyLink: 'Použít',
  removeLink: 'Odebrat odkaz',
  invalidLink: 'Zadejte webovou adresu (https://…) nebo e-mailový odkaz (mailto:…).',
  charactersLeft: {
    one: 'Zbývá {count} znak',
    few: 'Zbývají {count} znaky',
    other: 'Zbývá {count} znaků',
  },
};

export default richText;
