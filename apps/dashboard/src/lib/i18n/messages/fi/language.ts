import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Kieli',
  search: 'Hae kieltä',
  noResults: 'Kieltä ei löytynyt',
  changed: 'Kieleksi vaihdettiin {language}',
  loadFailed: 'Kielen {language} vaihtaminen epäonnistui',
  saveFailed: 'Kieltä ei voitu tallentaa tilillesi',
  saveFailedDesc: 'Se on käytössä vain tässä selaimessa. Valitse se myöhemmin uudelleen, jotta voit käyttää sitä muilla laitteillasi.',
  trigger: 'Kieli: {language}',
};

export default language;
