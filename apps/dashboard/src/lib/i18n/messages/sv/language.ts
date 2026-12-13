import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Språk',
  search: 'Sök språk',
  noResults: 'Inget språk hittades',
  changed: 'Språket har ändrats till {language}',
  loadFailed: 'Det gick inte att byta till {language}',
  trigger: 'Språk: {language}',
};

export default language;
