import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Jazyk',
  search: 'Hledat jazyk',
  noResults: 'Žádný jazyk nenalezen',
  changed: 'Jazyk změněn na {language}',
  loadFailed: 'Nepodařilo se přepnout na {language}',
  saveFailed: 'Jazyk se nepodařilo uložit do vašeho účtu',
  saveFailedDesc: 'Platí pouze v tomto prohlížeči. Zvolte jej později znovu, aby se použil i na dalších zařízeních.',
  trigger: 'Jazyk: {language}',
};

export default language;
