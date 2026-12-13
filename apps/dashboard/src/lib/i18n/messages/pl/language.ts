import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Język',
  search: 'Szukaj języka',
  noResults: 'Nie znaleziono języka',
  changed: 'Zmieniono język na {language}',
  loadFailed: 'Nie udało się przełączyć na {language}',
  trigger: 'Język: {language}',
};

export default language;
