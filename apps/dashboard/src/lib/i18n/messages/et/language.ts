import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Keel',
  search: 'Otsi keelt',
  noResults: 'Keelt ei leitud',
  changed: 'Keeleks on nüüd {language}',
  loadFailed: 'Keelele {language} ei õnnestunud lülituda',
  saveFailed: 'Keelevalikut ei saanud kontole salvestada',
  saveFailedDesc: 'Valik kehtib ainult selles brauseris. Teistes seadmetes kasutamiseks vali keel hiljem uuesti.',
  trigger: 'Keel: {language}',
};

export default language;
