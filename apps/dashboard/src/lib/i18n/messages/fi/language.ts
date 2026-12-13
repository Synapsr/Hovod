import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Kieli',
  search: 'Hae kieltä',
  noResults: 'Kieltä ei löytynyt',
  changed: 'Kieleksi vaihdettiin {language}',
  trigger: 'Kieli: {language}',
};

export default language;
