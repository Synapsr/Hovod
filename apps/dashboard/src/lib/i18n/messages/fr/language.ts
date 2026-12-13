import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Langue',
  search: 'Rechercher une langue',
  noResults: 'Aucune langue trouvée',
  changed: 'Langue changée : {language}',
  loadFailed: 'Impossible de passer en {language}',
  trigger: 'Langue : {language}',
};

export default language;
