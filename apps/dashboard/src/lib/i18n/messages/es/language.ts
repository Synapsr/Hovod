import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Idioma',
  search: 'Buscar idioma',
  noResults: 'No se encontró ningún idioma',
  changed: 'Idioma cambiado a {language}',
  loadFailed: 'No se pudo cambiar a {language}',
  saveFailed: 'No se pudo guardar el idioma en tu cuenta',
  saveFailedDesc: 'Solo se aplica en este navegador. Vuelve a elegirlo más tarde para usarlo en tus otros dispositivos.',
  trigger: 'Idioma: {language}',
};

export default language;
