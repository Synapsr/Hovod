import type { Messages } from '../../types.js';

const richText: Messages<'richText'> = {
  bold: 'Trom',
  italic: 'Cló iodálach',
  bulletList: 'Liosta urchair',
  numberedList: 'Liosta uimhrithe',
  link: 'Nasc',
  placeholder: 'Cuir cur síos leis...',
  formatting: 'Formáidiú',
  linkAddress: 'Seoladh an naisc',
  applyLink: 'Cuir i bhfeidhm',
  removeLink: 'Bain an nasc',
  invalidLink: 'Cuir isteach seoladh gréasáin (https://…) nó nasc ríomhphoist (mailto:…).',
  charactersLeft: {
    one: '{count} charachtar fágtha',
    two: '{count} charachtar fágtha',
    few: '{count} charachtar fágtha',
    many: '{count} gcarachtar fágtha',
    other: '{count} carachtar fágtha',
  },
};

export default richText;
