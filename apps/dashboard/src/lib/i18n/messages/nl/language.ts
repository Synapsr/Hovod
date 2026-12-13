import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Taal',
  search: 'Zoek een taal',
  noResults: 'Geen taal gevonden',
  changed: 'Taal gewijzigd naar {language}',
  loadFailed: 'Overschakelen naar {language} is mislukt',
  trigger: 'Taal: {language}',
};

export default language;
