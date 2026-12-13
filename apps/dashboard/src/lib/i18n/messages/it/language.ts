import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Lingua',
  search: 'Cerca una lingua',
  noResults: 'Nessuna lingua trovata',
  changed: 'Lingua cambiata in {language}',
  loadFailed: 'Impossibile passare a {language}',
  trigger: 'Lingua: {language}',
};

export default language;
