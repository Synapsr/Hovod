import type { Messages } from '../../types.js';

const watch: Messages<'watch'> = {
  loading: 'Nalaganje...',
  videoNotFound: 'Videoposnetka ni mogoče najti',
  chapters: 'Poglavja',
  transcript: 'Prepis',
  search: 'Iskanje...',
  noResults: 'Ni ujemanj',
  poweredBy: 'Omogoča',
  by: 'od',
  lightMode: 'Preklopi na svetli način',
  darkMode: 'Preklopi na temni način',
  comments: 'Komentarji',
  addComment: 'Dodajte komentar...',
  commentingAt: 'Komentiranje pri',
  send: 'Pošlji',
  name: 'Ime',
  email: 'E-pošta',
  noComments: 'Še ni komentarjev. Bodite prvi!',
  showMore: 'Prikaži več',
  showLess: 'Prikaži manj',
  commentsFailed: 'Komentarjev ni bilo mogoče naložiti',
  commentFailed: 'Vaš komentar ni bil poslan',
};

export default watch;
