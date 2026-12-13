import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Език',
  search: 'Търсене на език',
  noResults: 'Няма намерен език',
  changed: 'Езикът е сменен на {language}',
  loadFailed: 'Неуспешно превключване на {language}',
  saveFailed: 'Езикът не можа да бъде запазен в профила ви',
  saveFailedDesc: 'Прилага се само в този браузър. Изберете го отново по-късно, за да го използвате и на другите си устройства.',
  trigger: 'Език: {language}',
};

export default language;
