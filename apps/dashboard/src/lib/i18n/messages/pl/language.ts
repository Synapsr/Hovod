import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Język',
  search: 'Szukaj języka',
  noResults: 'Nie znaleziono języka',
  changed: 'Zmieniono język na {language}',
  loadFailed: 'Nie udało się przełączyć na {language}',
  saveFailed: 'Nie udało się zapisać języka na Twoim koncie',
  saveFailedDesc: 'Obowiązuje tylko w tej przeglądarce. Wybierz go ponownie później, aby używać go na innych urządzeniach.',
  trigger: 'Język: {language}',
};

export default language;
