import type { Messages } from '../../types.js';

const comments: Messages<'comments'> = {
  title: 'Коментари',
  count: {
    one: '{count} коментар',
    other: '{count} коментара',
  },
  sort: 'Сортиране на коментарите',
  sortNewest: 'Най-нови',
  sortOldest: 'Най-стари',
  sortTimeline: 'По време във видеото',
  placeholder: 'Добавете коментар…',
  send: 'Изпращане на коментар',
  attachTime: 'Прикачване на време {time}',
  detachTime: 'Премахване на време {time}',
  seekTo: 'Възпроизвеждане от {time}',
  commentingAs: 'Коментирате като {name}',
  changeIdentity: 'Промяна',
  empty: 'Все още няма коментари',
  emptyHint: 'Започнете разговора. Коментарът ви може да сочи към конкретен момент във видеоклипа.',
  loadFailed: 'Коментарите не можаха да се заредят',
  sendFailed: 'Коментарът ви не беше изпратен. Текстът ви е запазен.',
  sent: 'Коментарът е публикуван',
  shortcutHint: 'Ctrl + Enter за изпращане',
  name: 'Име',
  email: 'Имейл',
  invalidEmail: 'Въведете валиден имейл адрес.',
  markers: {
    one: '{count} коментар тук',
    other: '{count} коментара тук',
  },
  subset: {
    one: 'Показани са последните {shown} от {count} коментар. Сортирането се прилага за тях.',
    other: 'Показани са последните {shown} от {count} коментара. Сортирането се прилага за тях.',
  },
};

export default comments;
