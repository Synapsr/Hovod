import type { Messages } from '../../types.js';

const richText: Messages<'richText'> = {
  bold: 'Lihavointi',
  italic: 'Kursivointi',
  bulletList: 'Luettelomerkit',
  numberedList: 'Numeroitu luettelo',
  link: 'Linkki',
  placeholder: 'Lisää kuvaus...',
  formatting: 'Muotoilu',
  linkAddress: 'Linkin osoite',
  applyLink: 'Käytä',
  removeLink: 'Poista linkki',
  invalidLink: 'Anna verkko-osoite (https://…) tai sähköpostilinkki (mailto:…).',
  charactersLeft: '{count} merkkiä jäljellä',
};

export default richText;
