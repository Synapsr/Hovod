import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Langue',
  search: 'Rechercher une langue',
  noResults: 'Aucune langue trouvée',
  changed: 'Langue changée : {language}',
  loadFailed: 'Impossible de passer en {language}',
  saveFailed: 'Impossible d’enregistrer la langue sur votre compte',
  saveFailedDesc: 'Elle s’applique seulement dans ce navigateur. Choisissez-la à nouveau plus tard pour la retrouver sur vos autres appareils.',
  trigger: 'Langue : {language}',
};

export default language;
