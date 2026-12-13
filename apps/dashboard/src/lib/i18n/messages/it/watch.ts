import type { Messages } from '../../types.js';

const watch: Messages<'watch'> = {
  loading: 'Caricamento...',
  videoNotFound: 'Video non trovato',
  chapters: 'Capitoli',
  transcript: 'Trascrizione',
  search: 'Cerca...',
  noResults: 'Nessun risultato',
  poweredBy: 'Realizzato con',
  by: 'di',
  lightMode: 'Passa al tema chiaro',
  darkMode: 'Passa al tema scuro',
  comments: 'Commenti',
  addComment: 'Aggiungi un commento...',
  commentingAt: 'Commento a',
  send: 'Invia',
  name: 'Nome',
  email: 'Email',
  noComments: 'Ancora nessun commento. Scrivi il primo!',
  showMore: 'Mostra di più',
  showLess: 'Mostra meno',
  commentsFailed: 'Impossibile caricare i commenti',
  commentFailed: 'Il tuo commento non è stato inviato',
};

export default watch;
