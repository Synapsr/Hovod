import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Γλώσσα',
  search: 'Αναζήτηση γλώσσας',
  noResults: 'Δεν βρέθηκε γλώσσα',
  changed: 'Η γλώσσα άλλαξε σε {language}',
  loadFailed: 'Δεν ήταν δυνατή η αλλαγή σε {language}',
  trigger: 'Γλώσσα: {language}',
};

export default language;
