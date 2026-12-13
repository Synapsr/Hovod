import type { Messages } from '../../types.js';

const richText: Messages<'richText'> = {
  bold: 'Félkövér',
  italic: 'Dőlt',
  bulletList: 'Felsorolás',
  numberedList: 'Számozott lista',
  link: 'Hivatkozás',
  placeholder: 'Leírás hozzáadása...',
  formatting: 'Formázás',
  linkAddress: 'Hivatkozás címe',
  applyLink: 'Alkalmazás',
  removeLink: 'Hivatkozás eltávolítása',
  invalidLink: 'Adjon meg webcímet (https://…) vagy e-mail-hivatkozást (mailto:…).',
  charactersLeft: {
    one: 'Hátralévő karakterek: {count}',
    other: 'Hátralévő karakterek: {count}',
  },
};

export default richText;
