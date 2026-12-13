import type { Messages } from '../../types.js';

const watch: Messages<'watch'> = {
  loading: 'Laadimine...',
  videoNotFound: 'Videot ei leitud',
  chapters: 'Peatükid',
  transcript: 'Transkriptsioon',
  search: 'Otsing...',
  noResults: 'Vasteid ei leitud',
  poweredBy: 'Platvorm:',
  by: 'autor:',
  lightMode: 'Lülitu heledale režiimile',
  darkMode: 'Lülitu tumedale režiimile',
  comments: 'Kommentaarid',
  addComment: 'Lisa kommentaar…',
  commentingAt: 'Kommentaar ajal',
  send: 'Saada',
  name: 'Nimi',
  email: 'E-post',
  noComments: 'Kommentaare veel pole. Kirjuta esimene!',
  showMore: 'Näita rohkem',
  showLess: 'Näita vähem',
  commentsFailed: 'Kommentaare ei saanud laadida',
  commentFailed: 'Kommentaari ei saadetud',
};

export default watch;
