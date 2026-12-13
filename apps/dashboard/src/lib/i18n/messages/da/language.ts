import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Sprog',
  search: 'Søg efter sprog',
  noResults: 'Intet sprog fundet',
  changed: 'Sproget er skiftet til {language}',
  loadFailed: 'Kunne ikke skifte til {language}',
  trigger: 'Sprog: {language}',
};

export default language;
