import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Valoda',
  search: 'Meklēt valodu',
  noResults: 'Valoda nav atrasta',
  changed: 'Valoda nomainīta uz {language}',
  loadFailed: 'Neizdevās pārslēgties uz {language}',
  saveFailed: 'Neizdevās saglabāt valodu kontā',
  saveFailedDesc: 'Valoda ir spēkā tikai šajā pārlūkprogrammā. Lai to lietotu citās ierīcēs, vēlāk izvēlieties to vēlreiz.',
  trigger: 'Valoda: {language}',
};

export default language;
