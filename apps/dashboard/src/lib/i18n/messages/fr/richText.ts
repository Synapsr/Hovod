import type { Messages } from '../../types.js';

const richText: Messages<'richText'> = {
  bold: 'Gras',
  italic: 'Italique',
  bulletList: 'Liste à puces',
  numberedList: 'Liste numérotée',
  link: 'Lien',
  placeholder: 'Ajouter une description...',
  formatting: 'Mise en forme',
  linkAddress: 'Adresse du lien',
  applyLink: 'Appliquer',
  removeLink: 'Retirer le lien',
  invalidLink: 'Saisissez une adresse web (https://…) ou un lien e-mail (mailto:…).',
  charactersLeft: {
    one: '{count} caractère restant',
    other: '{count} caractères restants',
  },
};

export default richText;
