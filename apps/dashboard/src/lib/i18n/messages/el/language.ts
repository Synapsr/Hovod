import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Γλώσσα',
  search: 'Αναζήτηση γλώσσας',
  noResults: 'Δεν βρέθηκε γλώσσα',
  changed: 'Η γλώσσα άλλαξε σε {language}',
  loadFailed: 'Δεν ήταν δυνατή η αλλαγή σε {language}',
  saveFailed: 'Δεν ήταν δυνατή η αποθήκευση της γλώσσας στον λογαριασμό σας',
  saveFailedDesc: 'Ισχύει μόνο σε αυτό το πρόγραμμα περιήγησης. Επιλέξτε την ξανά αργότερα για χρήση στις άλλες συσκευές σας.',
  trigger: 'Γλώσσα: {language}',
};

export default language;
