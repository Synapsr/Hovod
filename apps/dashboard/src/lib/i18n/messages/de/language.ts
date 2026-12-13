import type { Messages } from '../../types.js';

const language: Messages<'language'> = {
  label: 'Sprache',
  search: 'Sprache suchen',
  noResults: 'Keine Sprache gefunden',
  changed: 'Sprache auf {language} umgestellt',
  loadFailed: 'Wechsel zu {language} nicht möglich',
  saveFailed: 'Die Sprache konnte nicht in Ihrem Konto gespeichert werden',
  saveFailedDesc: 'Sie gilt nur in diesem Browser. Wählen Sie sie später erneut, um sie auf Ihren anderen Geräten zu nutzen.',
  trigger: 'Sprache: {language}',
};

export default language;
