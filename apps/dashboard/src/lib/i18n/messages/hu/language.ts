import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Nyelv',
  search: 'Nyelv keresése',
  noResults: 'Nincs ilyen nyelv',
  changed: 'A nyelv módosítva: {language}',
  loadFailed: 'Nem sikerült átváltani erre: {language}',
  saveFailed: 'Nem sikerült menteni a nyelvet a fiókjában',
  saveFailedDesc: 'A beállítás csak ebben a böngészőben érvényes. Válassza ki később újra, hogy más eszközein is használhassa.',
  trigger: 'Nyelv: {language}',
};

export default language;
