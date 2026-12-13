import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Jazyk',
  search: 'Hľadať jazyk',
  noResults: 'Jazyk sa nenašiel',
  changed: 'Jazyk bol zmenený na {language}',
  loadFailed: 'Nepodarilo sa prepnúť na {language}',
  trigger: 'Jazyk: {language}',
};

export default language;
