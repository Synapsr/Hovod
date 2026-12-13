import type { Messages } from '../../types.js';

const watch: Messages<'watch'> = {
  loading: 'Á lódáil...',
  videoNotFound: 'Níor aimsíodh an físeán',
  chapters: 'Caibidlí',
  transcript: 'Tras-scríbhinn',
  search: 'Cuardaigh...',
  noResults: 'Níor aimsíodh meaitseáil',
  poweredBy: 'Le tacaíocht ó',
  by: 'le',
  lightMode: 'Athraigh go mód geal',
  darkMode: 'Athraigh go mód dorcha',
  comments: 'Tráchtanna',
  addComment: 'Cuir trácht leis…',
  commentingAt: 'Trácht ag',
  send: 'Seol',
  name: 'Ainm',
  email: 'Ríomhphost',
  noComments: 'Níl tráchtanna ann fós. Scríobh an chéad cheann!',
  showMore: 'Taispeáin tuilleadh',
  showLess: 'Taispeáin níos lú',
  commentsFailed: 'Níorbh fhéidir na tráchtanna a lódáil',
  commentFailed: 'Níor seoladh do thrácht',
};

export default watch;
