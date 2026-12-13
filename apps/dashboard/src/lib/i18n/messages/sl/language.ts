import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Jezik',
  search: 'Iskanje jezika',
  noResults: 'Jezika ni mogoče najti',
  changed: 'Jezik je spremenjen v {language}',
  loadFailed: 'Preklop na {language} ni uspel',
  saveFailed: 'Jezika ni bilo mogoče shraniti v vaš račun',
  saveFailedDesc: 'Velja samo v tem brskalniku. Izberite ga znova pozneje, da ga uporabite tudi na drugih napravah.',
  trigger: 'Jezik: {language}',
};

export default language;
