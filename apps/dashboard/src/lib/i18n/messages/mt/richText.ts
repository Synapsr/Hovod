import type { Messages } from '../../types.js';

const richText: Messages<'richText'> = {
  bold: 'Grassett',
  italic: 'Korsiv',
  bulletList: 'Lista bil-punti',
  numberedList: 'Lista numerata',
  link: 'Link',
  placeholder: 'Żid deskrizzjoni...',
  formatting: 'Ifformattjar',
  linkAddress: 'Indirizz tal-link',
  applyLink: 'Applika',
  removeLink: 'Neħħi l-link',
  invalidLink: 'Daħħal indirizz tal-web (https://…) jew link tal-email (mailto:…).',
  charactersLeft: {
    one: 'Fadal {count} karattru',
    two: 'Fadal {count} karattri',
    few: 'Fadal {count} karattri',
    many: 'Fadal {count}-il karattru',
    other: 'Fadal {count} karattru',
  },
};

export default richText;
