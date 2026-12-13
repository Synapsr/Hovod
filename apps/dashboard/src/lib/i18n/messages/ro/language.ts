import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Limbă',
  search: 'Caută o limbă',
  noResults: 'Nicio limbă găsită',
  changed: 'Limba a fost schimbată în {language}',
  loadFailed: 'Nu s-a putut trece la {language}',
  saveFailed: 'Limba nu a putut fi salvată în contul dvs.',
  saveFailedDesc: 'Se aplică doar în acest browser. Alegeți-o din nou mai târziu pentru a o folosi și pe celelalte dispozitive.',
  trigger: 'Limbă: {language}',
};

export default language;
