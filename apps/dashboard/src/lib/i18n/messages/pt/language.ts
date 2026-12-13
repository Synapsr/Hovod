import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Idioma',
  search: 'Pesquisar idioma',
  noResults: 'Nenhum idioma encontrado',
  changed: 'Idioma alterado para {language}',
  loadFailed: 'Não foi possível mudar para {language}',
  saveFailed: 'Não foi possível guardar o idioma na sua conta',
  saveFailedDesc: 'Aplica-se apenas neste navegador. Escolha-o novamente mais tarde para o usar nos outros dispositivos.',
  trigger: 'Idioma: {language}',
};

export default language;
