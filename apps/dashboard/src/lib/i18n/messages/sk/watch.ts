import type { Messages } from '../../types.js';

const watch: Messages<'watch'> = {
  loading: 'Načítava sa...',
  videoNotFound: 'Video sa nenašlo',
  chapters: 'Kapitoly',
  transcript: 'Prepis',
  search: 'Hľadať...',
  noResults: 'Nenašli sa žiadne zhody',
  poweredBy: 'Beží na',
  by: 'od',
  lightMode: 'Prepnúť na svetlý režim',
  darkMode: 'Prepnúť na tmavý režim',
  comments: 'Komentáre',
  addComment: 'Pridať komentár...',
  commentingAt: 'Komentár v čase',
  send: 'Odoslať',
  name: 'Meno',
  email: 'E-mail',
  noComments: 'Zatiaľ žiadne komentáre. Buďte prvý!',
  showMore: 'Zobraziť viac',
  showLess: 'Zobraziť menej',
  commentsFailed: 'Komentáre sa nepodarilo načítať',
  commentFailed: 'Váš komentár nebol odoslaný',
};

export default watch;
