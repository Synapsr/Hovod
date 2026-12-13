import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Език',
  search: 'Търсене на език',
  noResults: 'Няма намерен език',
  changed: 'Езикът е сменен на {language}',
  loadFailed: 'Неуспешно превключване на {language}',
  trigger: 'Език: {language}',
};

export default language;
