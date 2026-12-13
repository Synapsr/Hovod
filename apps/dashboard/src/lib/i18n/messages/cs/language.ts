import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Jazyk',
  search: 'Hledat jazyk',
  noResults: 'Žádný jazyk nenalezen',
  changed: 'Jazyk změněn na {language}',
  loadFailed: 'Nepodařilo se přepnout na {language}',
  trigger: 'Jazyk: {language}',
};

export default language;
