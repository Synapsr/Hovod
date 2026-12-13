import type { Messages } from '../../types.js';

const watch: Messages<'watch'> = {
  loading: 'Зареждане...',
  videoNotFound: 'Видеоклипът не е намерен',
  chapters: 'Глави',
  transcript: 'Транскрипция',
  search: 'Търсене...',
  noResults: 'Няма намерени съвпадения',
  poweredBy: 'Задвижвано от',
  by: 'от',
  lightMode: 'Превключване към светъл режим',
  darkMode: 'Превключване към тъмен режим',
  comments: 'Коментари',
  addComment: 'Добавете коментар...',
  commentingAt: 'Коментар на',
  send: 'Изпращане',
  name: 'Име',
  email: 'Имейл',
  noComments: 'Все още няма коментари. Бъдете първи!',
  showMore: 'Показване на повече',
  showLess: 'Показване на по-малко',
  commentsFailed: 'Коментарите не можаха да се заредят',
  commentFailed: 'Коментарът ви не беше изпратен',
};

export default watch;
