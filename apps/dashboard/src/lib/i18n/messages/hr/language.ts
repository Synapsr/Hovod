import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Jezik',
  search: 'Pretraži jezike',
  noResults: 'Jezik nije pronađen',
  changed: 'Jezik je promijenjen u {language}',
  loadFailed: 'Prebacivanje na {language} nije uspjelo',
  saveFailed: 'Jezik nije bilo moguće spremiti na vaš račun',
  saveFailedDesc: 'Primjenjuje se samo u ovom pregledniku. Odaberite ga ponovno kasnije kako biste ga koristili i na drugim uređajima.',
  trigger: 'Jezik: {language}',
};

export default language;
