import type { Messages } from '../../types.js';

const comments: Messages<'comments'> = {
  title: 'Komentarze',
  count_one: '{count} komentarz',
  count_other: '{count} komentarzy',
  sort: 'Sortuj komentarze',
  sortNewest: 'Najnowsze',
  sortOldest: 'Najstarsze',
  sortTimeline: 'Według czasu filmu',
  placeholder: 'Dodaj komentarz…',
  send: 'Wyślij komentarz',
  attachTime: 'Dołącz moment {time}',
  detachTime: 'Usuń moment {time}',
  seekTo: 'Odtwórz od {time}',
  commentingAs: 'Komentujesz jako {name}',
  changeIdentity: 'Zmień',
  empty: 'Brak komentarzy',
  emptyHint: 'Rozpocznij dyskusję. Twój komentarz może wskazywać konkretny moment w filmie.',
  loadFailed: 'Nie udało się wczytać komentarzy',
  sendFailed: 'Nie udało się wysłać komentarza. Twój tekst został zachowany.',
  sent: 'Dodano komentarz',
  shortcutHint: 'Ctrl + Enter, aby wysłać',
  name: 'Imię',
  email: 'E-mail',
  invalidEmail: 'Podaj prawidłowy adres e-mail.',
  markers_one: '{count} komentarz w tym miejscu',
  markers_other: '{count} komentarzy w tym miejscu',
  subset: 'Wyświetlanie {shown} najnowszych z {total} komentarzy. Sortowanie dotyczy tej listy.',
};

export default comments;
