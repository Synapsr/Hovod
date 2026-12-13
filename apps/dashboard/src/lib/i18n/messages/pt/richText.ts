import type { Messages } from '../../types.js';

const richText: Messages<'richText'> = {
  bold: 'Negrito',
  italic: 'Itálico',
  bulletList: 'Lista com marcas',
  numberedList: 'Lista numerada',
  link: 'Ligação',
  placeholder: 'Adicionar uma descrição...',
  formatting: 'Formatação',
  linkAddress: 'Endereço da ligação',
  applyLink: 'Aplicar',
  removeLink: 'Remover ligação',
  invalidLink: 'Introduza um endereço web (https://…) ou uma ligação de email (mailto:…).',
  charactersLeft: {
    one: 'Falta {count} carácter',
    other: 'Faltam {count} caracteres',
  },
};

export default richText;
