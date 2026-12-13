import type { Messages } from '../../types.js';

const richText: Messages<'richText'> = {
  bold: 'Negrita',
  italic: 'Cursiva',
  bulletList: 'Lista con viñetas',
  numberedList: 'Lista numerada',
  link: 'Enlace',
  placeholder: 'Agregar una descripción...',
  formatting: 'Formato',
  linkAddress: 'Dirección del enlace',
  applyLink: 'Aplicar',
  removeLink: 'Quitar el enlace',
  invalidLink: 'Introduce una dirección web (https://…) o un enlace de correo (mailto:…).',
  charactersLeft: {
    one: 'Queda {count} carácter',
    other: 'Quedan {count} caracteres',
  },
};

export default richText;
