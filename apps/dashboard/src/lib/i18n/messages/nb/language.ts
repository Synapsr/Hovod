import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Språk',
  search: 'Søk etter språk',
  noResults: 'Fant ingen språk',
  changed: 'Språket er endret til {language}',
  loadFailed: 'Kunne ikke bytte til {language}',
  saveFailed: 'Kunne ikke lagre språket på kontoen din',
  saveFailedDesc: 'Det gjelder bare i denne nettleseren. Velg det på nytt senere for å bruke det på de andre enhetene dine.',
  trigger: 'Språk: {language}',
};

export default language;
