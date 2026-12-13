import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Jezik',
  search: 'Pretraži jezike',
  noResults: 'Jezik nije pronađen',
  changed: 'Jezik je promijenjen u {language}',
  loadFailed: 'Prebacivanje na {language} nije uspjelo',
  trigger: 'Jezik: {language}',
};

export default language;
