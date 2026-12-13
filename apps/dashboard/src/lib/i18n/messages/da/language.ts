import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Sprog',
  search: 'Søg efter sprog',
  noResults: 'Intet sprog fundet',
  changed: 'Sproget er skiftet til {language}',
  loadFailed: 'Kunne ikke skifte til {language}',
  saveFailed: 'Sproget kunne ikke gemmes på din konto',
  saveFailedDesc: 'Det gælder kun i denne browser. Vælg det igen senere for at bruge det på dine andre enheder.',
  trigger: 'Sprog: {language}',
};

export default language;
