import type { Messages } from '../../types.js';

const comments: Messages<'comments'> = {
  title: 'Komentarze',
  count: {
    one: '{count} komentarz',
    few: '{count} komentarze',
    many: '{count} komentarzy',
    other: '{count} komentarza',
  },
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
  markers: {
    one: '{count} komentarz w tym miejscu',
    few: '{count} komentarze w tym miejscu',
    many: '{count} komentarzy w tym miejscu',
    other: '{count} komentarza w tym miejscu',
  },
  subset: {
    one: 'Wyświetlanie {shown} najnowszych z {count} komentarza. Sortowanie dotyczy tej listy.',
    few: 'Wyświetlanie {shown} najnowszych z {count} komentarzy. Sortowanie dotyczy tej listy.',
    many: 'Wyświetlanie {shown} najnowszych z {count} komentarzy. Sortowanie dotyczy tej listy.',
    other: 'Wyświetlanie {shown} najnowszych z {count} komentarza. Sortowanie dotyczy tej listy.',
  },
};

export default comments;
