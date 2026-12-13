import type { Messages } from '../../types.js';

const comments: Messages<'comments'> = {
  title: 'Komentari',
  count: {
    one: '{count} komentar',
    few: '{count} komentara',
    other: '{count} komentara',
  },
  sort: 'Sortiraj komentare',
  sortNewest: 'Najnoviji',
  sortOldest: 'Najstariji',
  sortTimeline: 'Po vremenu videa',
  placeholder: 'Dodajte komentar…',
  send: 'Pošalji komentar',
  attachTime: 'Priloži vrijeme {time}',
  detachTime: 'Ukloni vrijeme {time}',
  seekTo: 'Reproduciraj od {time}',
  commentingAs: 'Komentirate kao {name}',
  changeIdentity: 'Promijeni',
  empty: 'Još nema komentara',
  emptyHint: 'Započnite razgovor. Vaš komentar može upućivati na određeni trenutak u videozapisu.',
  loadFailed: 'Komentare nije bilo moguće učitati',
  sendFailed: 'Vaš komentar nije poslan. Vaš je tekst i dalje ovdje.',
  sent: 'Komentar objavljen',
  shortcutHint: 'Ctrl + Enter za slanje',
  name: 'Ime',
  email: 'E-pošta',
  invalidEmail: 'Unesite valjanu adresu e-pošte.',
  markers: {
    one: '{count} komentar ovdje',
    few: '{count} komentara ovdje',
    other: '{count} komentara ovdje',
  },
  subset: {
    one: 'Prikazano je {shown} najnovijih od ukupno {count} komentara. Sortiranje se odnosi na njih.',
    few: 'Prikazano je {shown} najnovijih od ukupno {count} komentara. Sortiranje se odnosi na njih.',
    other: 'Prikazano je {shown} najnovijih od ukupno {count} komentara. Sortiranje se odnosi na njih.',
  },
};

export default comments;
