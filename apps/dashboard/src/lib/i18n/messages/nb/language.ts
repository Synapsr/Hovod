import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Språk',
  search: 'Søk etter språk',
  noResults: 'Fant ingen språk',
  changed: 'Språket er endret til {language}',
  loadFailed: 'Kunne ikke bytte til {language}',
  trigger: 'Språk: {language}',
};

export default language;
