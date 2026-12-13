import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Kieli',
  search: 'Hae kieltä',
  noResults: 'Kieltä ei löytynyt',
  changed: 'Kieleksi vaihdettiin {language}',
  loadFailed: 'Kielen {language} vaihtaminen epäonnistui',
  trigger: 'Kieli: {language}',
};

export default language;
