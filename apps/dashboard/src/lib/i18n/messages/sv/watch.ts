import type { Messages } from '../../types.js';

const watch: Messages<'watch'> = {
  loading: 'Läser in...',
  videoNotFound: 'Videon hittades inte',
  chapters: 'Kapitel',
  transcript: 'Transkription',
  search: 'Sök...',
  noResults: 'Inga träffar',
  poweredBy: 'Drivs av',
  by: 'av',
  lightMode: 'Byt till ljust läge',
  darkMode: 'Byt till mörkt läge',
  comments: 'Kommentarer',
  addComment: 'Skriv en kommentar...',
  commentingAt: 'Kommenterar vid',
  send: 'Skicka',
  name: 'Namn',
  email: 'E-post',
  noComments: 'Inga kommentarer ännu. Bli först!',
  showMore: 'Visa mer',
  showLess: 'Visa mindre',
  commentsFailed: 'Det gick inte att läsa in kommentarerna',
  commentFailed: 'Din kommentar skickades inte',
};

export default watch;
