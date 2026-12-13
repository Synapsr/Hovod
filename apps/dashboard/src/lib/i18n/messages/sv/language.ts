import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Språk',
  search: 'Sök språk',
  noResults: 'Inget språk hittades',
  changed: 'Språket har ändrats till {language}',
  loadFailed: 'Det gick inte att byta till {language}',
  saveFailed: 'Det gick inte att spara språket i ditt konto',
  saveFailedDesc: 'Det gäller bara i den här webbläsaren. Välj det igen senare för att använda det på dina andra enheter.',
  trigger: 'Språk: {language}',
};

export default language;
