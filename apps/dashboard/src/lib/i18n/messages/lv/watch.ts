import type { Messages } from '../../types.js';

const watch: Messages<'watch'> = {
  loading: 'Ielādē...',
  videoNotFound: 'Video nav atrasts',
  chapters: 'Nodaļas',
  transcript: 'Transkripts',
  search: 'Meklēt...',
  noResults: 'Nav rezultātu',
  poweredBy: 'Nodrošina',
  by: 'autors:',
  lightMode: 'Pārslēgties uz gaišo režīmu',
  darkMode: 'Pārslēgties uz tumšo režīmu',
  comments: 'Komentāri',
  addComment: 'Pievienot komentāru…',
  commentingAt: 'Komentārs pie',
  send: 'Sūtīt',
  name: 'Vārds',
  email: 'E-pasts',
  noComments: 'Vēl nav komentāru. Pievienojiet pirmo!',
  showMore: 'Rādīt vairāk',
  showLess: 'Rādīt mazāk',
  commentsFailed: 'Neizdevās ielādēt komentārus',
  commentFailed: 'Komentārs netika nosūtīts',
};

export default watch;
