import type { Messages } from '../../types.js';

const watch: Messages<'watch'> = {
  loading: 'Indlæser...',
  videoNotFound: 'Videoen blev ikke fundet',
  chapters: 'Kapitler',
  transcript: 'Transskription',
  search: 'Søg...',
  noResults: 'Ingen resultater',
  poweredBy: 'Drevet af',
  by: 'af',
  lightMode: 'Skift til lyst tema',
  darkMode: 'Skift til mørkt tema',
  comments: 'Kommentarer',
  addComment: 'Skriv en kommentar...',
  commentingAt: 'Kommenterer ved',
  send: 'Send',
  name: 'Navn',
  email: 'E-mail',
  noComments: 'Ingen kommentarer endnu. Bliv den første!',
  showMore: 'Vis mere',
  showLess: 'Vis mindre',
  commentsFailed: 'Kommentarerne kunne ikke indlæses',
  commentFailed: 'Din kommentar blev ikke sendt',
};

export default watch;
