import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Valoda',
  search: 'Meklēt valodu',
  noResults: 'Valoda nav atrasta',
  changed: 'Valoda nomainīta uz {language}',
  loadFailed: 'Neizdevās pārslēgties uz {language}',
  trigger: 'Valoda: {language}',
};

export default language;
