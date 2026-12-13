import type { Messages } from '../../types.js';

const comments: Messages<'comments'> = {
  title: 'Komentáře',
  count: {
    one: '{count} komentář',
    few: '{count} komentáře',
    other: '{count} komentářů',
  },
  sort: 'Seřadit komentáře',
  sortNewest: 'Nejnovější',
  sortOldest: 'Nejstarší',
  sortTimeline: 'Podle času videa',
  placeholder: 'Přidat komentář…',
  send: 'Odeslat komentář',
  attachTime: 'Připojit čas {time}',
  detachTime: 'Odebrat čas {time}',
  seekTo: 'Přehrát od {time}',
  commentingAs: 'Komentujete jako {name}',
  changeIdentity: 'Změnit',
  empty: 'Zatím žádné komentáře',
  emptyHint: 'Začněte diskuzi. Váš komentář může odkazovat na konkrétní okamžik ve videu.',
  loadFailed: 'Komentáře se nepodařilo načíst',
  sendFailed: 'Váš komentář nebyl odeslán. Text zůstal zachován.',
  sent: 'Komentář odeslán',
  shortcutHint: 'Ctrl + Enter pro odeslání',
  name: 'Jméno',
  email: 'E-mail',
  invalidEmail: 'Zadejte platnou e-mailovou adresu.',
  markers: {
    one: '{count} komentář v tomto místě',
    few: '{count} komentáře v tomto místě',
    other: '{count} komentářů v tomto místě',
  },
  subset: {
    one: 'Zobrazuje se {shown} nejnovějších z {count} komentáře. Řazení platí pro tento výběr.',
    few: 'Zobrazuje se {shown} nejnovějších z {count} komentářů. Řazení platí pro tento výběr.',
    other: 'Zobrazuje se {shown} nejnovějších z {count} komentářů. Řazení platí pro tento výběr.',
  },
};

export default comments;
