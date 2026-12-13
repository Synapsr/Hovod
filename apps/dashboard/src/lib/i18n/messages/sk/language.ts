import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Jazyk',
  search: 'Hľadať jazyk',
  noResults: 'Jazyk sa nenašiel',
  changed: 'Jazyk bol zmenený na {language}',
  loadFailed: 'Nepodarilo sa prepnúť na {language}',
  saveFailed: 'Jazyk sa nepodarilo uložiť do vášho účtu',
  saveFailedDesc: 'Platí len v tomto prehliadači. Zvoľte ho neskôr znova, aby sa použil aj na ďalších zariadeniach.',
  trigger: 'Jazyk: {language}',
};

export default language;
