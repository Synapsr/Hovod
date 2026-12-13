import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Taal',
  search: 'Zoek een taal',
  noResults: 'Geen taal gevonden',
  changed: 'Taal gewijzigd naar {language}',
  loadFailed: 'Overschakelen naar {language} is mislukt',
  saveFailed: 'De taal kon niet in je account worden opgeslagen',
  saveFailedDesc: 'Ze geldt alleen in deze browser. Kies haar later opnieuw om haar op je andere apparaten te gebruiken.',
  trigger: 'Taal: {language}',
};

export default language;
