import type { Messages } from '../../types.js';

const watch: Messages<'watch'> = {
  loading: 'Betöltés...',
  videoNotFound: 'A videó nem található',
  chapters: 'Fejezetek',
  transcript: 'Átirat',
  search: 'Keresés...',
  noResults: 'Nincs találat',
  poweredBy: 'Szolgáltató:',
  by: 'szerző:',
  lightMode: 'Váltás világos módra',
  darkMode: 'Váltás sötét módra',
  comments: 'Hozzászólások',
  addComment: 'Hozzászólás írása…',
  commentingAt: 'Hozzászólás itt:',
  send: 'Küldés',
  name: 'Név',
  email: 'E-mail-cím',
  noComments: 'Még nincs hozzászólás. Írja meg az elsőt!',
  showMore: 'Több',
  showLess: 'Kevesebb',
  commentsFailed: 'Nem sikerült betölteni a hozzászólásokat',
  commentFailed: 'A hozzászólást nem sikerült elküldeni',
};

export default watch;
