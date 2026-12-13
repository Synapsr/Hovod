import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Lingua',
  search: 'Cerca una lingua',
  noResults: 'Nessuna lingua trovata',
  changed: 'Lingua cambiata in {language}',
  loadFailed: 'Impossibile passare a {language}',
  saveFailed: 'Impossibile salvare la lingua nel tuo account',
  saveFailedDesc: 'Vale solo in questo browser. Sceglila di nuovo più tardi per usarla sugli altri dispositivi.',
  trigger: 'Lingua: {language}',
};

export default language;
