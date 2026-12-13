import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Kalba',
  search: 'Ieškoti kalbos',
  noResults: 'Kalba nerasta',
  changed: 'Kalba pakeista į {language}',
  loadFailed: 'Nepavyko perjungti į {language}',
  saveFailed: 'Nepavyko išsaugoti kalbos paskyroje',
  saveFailedDesc: 'Kalba taikoma tik šioje naršyklėje. Jei norite ją naudoti kituose įrenginiuose, vėliau pasirinkite dar kartą.',
  trigger: 'Kalba: {language}',
};

export default language;
