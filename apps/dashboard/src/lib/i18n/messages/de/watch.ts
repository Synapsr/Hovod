import type { Messages } from '../../types.js';

const watch: Messages<'watch'> = {
  loading: 'Laden...',
  videoNotFound: 'Video nicht gefunden',
  chapters: 'Kapitel',
  transcript: 'Transkription',
  search: 'Suchen...',
  noResults: 'Keine Ergebnisse',
  poweredBy: 'Bereitgestellt von',
  by: 'von',
  lightMode: 'Zum hellen Modus wechseln',
  darkMode: 'Zum dunklen Modus wechseln',
  comments: 'Kommentare',
  addComment: 'Kommentar hinzufügen...',
  commentingAt: 'Kommentar bei',
  send: 'Senden',
  name: 'Name',
  email: 'E-Mail',
  noComments: 'Noch keine Kommentare. Schreiben Sie den ersten!',
  showMore: 'Mehr anzeigen',
  showLess: 'Weniger anzeigen',
  commentsFailed: 'Kommentare konnten nicht geladen werden',
  commentFailed: 'Dein Kommentar wurde nicht gesendet',
};

export default watch;
