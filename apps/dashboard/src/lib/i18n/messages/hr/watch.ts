import type { Messages } from '../../types.js';

const watch: Messages<'watch'> = {
  loading: 'Učitavanje...',
  videoNotFound: 'Videozapis nije pronađen',
  chapters: 'Poglavlja',
  transcript: 'Transkript',
  search: 'Pretraži...',
  noResults: 'Nema rezultata',
  poweredBy: 'Pokreće',
  by: 'od',
  lightMode: 'Prebaci na svijetli način',
  darkMode: 'Prebaci na tamni način',
  comments: 'Komentari',
  addComment: 'Dodajte komentar...',
  commentingAt: 'Komentar u',
  send: 'Pošalji',
  name: 'Ime',
  email: 'E-pošta',
  noComments: 'Još nema komentara. Budite prvi!',
  showMore: 'Prikaži više',
  showLess: 'Prikaži manje',
  commentsFailed: 'Komentare nije bilo moguće učitati',
  commentFailed: 'Vaš komentar nije poslan',
};

export default watch;
