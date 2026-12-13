import type { Messages } from '../../types.js';

const comments: Messages<'comments'> = {
  title: 'Komentáre',
  count: {
    one: '{count} komentár',
    few: '{count} komentáre',
    other: '{count} komentárov',
  },
  sort: 'Zoradiť komentáre',
  sortNewest: 'Najnovšie',
  sortOldest: 'Najstaršie',
  sortTimeline: 'Podľa času videa',
  placeholder: 'Pridať komentár…',
  send: 'Odoslať komentár',
  attachTime: 'Pripojiť čas {time}',
  detachTime: 'Odobrať čas {time}',
  seekTo: 'Prehrať od {time}',
  commentingAs: 'Komentujete ako {name}',
  changeIdentity: 'Zmeniť',
  empty: 'Zatiaľ žiadne komentáre',
  emptyHint: 'Začnite diskusiu. Váš komentár môže odkazovať na konkrétny okamih vo videu.',
  loadFailed: 'Komentáre sa nepodarilo načítať',
  sendFailed: 'Váš komentár nebol odoslaný. Text zostal zachovaný.',
  sent: 'Komentár pridaný',
  shortcutHint: 'Ctrl + Enter na odoslanie',
  name: 'Meno',
  email: 'E-mail',
  invalidEmail: 'Zadajte platnú e-mailovú adresu.',
  markers: {
    one: '{count} komentár na tomto mieste',
    few: '{count} komentáre na tomto mieste',
    other: '{count} komentárov na tomto mieste',
  },
  subset: {
    one: 'Zobrazuje sa {shown} najnovších z {count} komentára. Zoradenie platí pre tento výber.',
    few: 'Zobrazuje sa {shown} najnovších z {count} komentárov. Zoradenie platí pre tento výber.',
    other: 'Zobrazuje sa {shown} najnovších z {count} komentárov. Zoradenie platí pre tento výber.',
  },
};

export default comments;
