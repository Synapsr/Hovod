import type { Messages } from '../../types.js';

const watch: Messages<'watch'> = {
  loading: 'Laster inn...',
  videoNotFound: 'Fant ikke videoen',
  chapters: 'Kapitler',
  transcript: 'Transkripsjon',
  search: 'Søk...',
  noResults: 'Ingen treff',
  poweredBy: 'Drevet av',
  by: 'av',
  lightMode: 'Bytt til lys modus',
  darkMode: 'Bytt til mørk modus',
  comments: 'Kommentarer',
  addComment: 'Skriv en kommentar...',
  commentingAt: 'Kommenterer ved',
  send: 'Send',
  name: 'Navn',
  email: 'E-post',
  noComments: 'Ingen kommentarer ennå. Bli den første!',
  showMore: 'Vis mer',
  showLess: 'Vis mindre',
  commentsFailed: 'Kunne ikke laste inn kommentarene',
  commentFailed: 'Kommentaren din ble ikke sendt',
};

export default watch;
