import type { Messages } from '../../types.js';

const comments: Messages<'comments'> = {
  title: 'Komentarji',
  count: {
    one: '{count} komentar',
    two: '{count} komentarja',
    few: '{count} komentarji',
    other: '{count} komentarjev',
  },
  sort: 'Razvrsti komentarje',
  sortNewest: 'Najnovejši',
  sortOldest: 'Najstarejši',
  sortTimeline: 'Po času videa',
  placeholder: 'Dodajte komentar…',
  send: 'Pošlji komentar',
  attachTime: 'Priloži čas {time}',
  detachTime: 'Odstrani čas {time}',
  seekTo: 'Predvajaj od {time}',
  commentingAs: 'Komentirate kot {name}',
  changeIdentity: 'Spremeni',
  empty: 'Še ni komentarjev',
  emptyHint: 'Začnite razpravo. Vaš komentar lahko kaže na določen trenutek v videoposnetku.',
  loadFailed: 'Komentarjev ni bilo mogoče naložiti',
  sendFailed: 'Vaš komentar ni bil poslan. Besedilo je ostalo ohranjeno.',
  sent: 'Komentar objavljen',
  shortcutHint: 'Ctrl + Enter za pošiljanje',
  name: 'Ime',
  email: 'E-pošta',
  invalidEmail: 'Vnesite veljaven e-poštni naslov.',
  markers: {
    one: '{count} komentar na tem mestu',
    two: '{count} komentarja na tem mestu',
    few: '{count} komentarji na tem mestu',
    other: '{count} komentarjev na tem mestu',
  },
  subset: {
    one: 'Prikazanih je {shown} najnovejših od {count} komentarja. Razvrščanje velja za ta nabor.',
    two: 'Prikazanih je {shown} najnovejših od {count} komentarjev. Razvrščanje velja za ta nabor.',
    few: 'Prikazanih je {shown} najnovejših od {count} komentarjev. Razvrščanje velja za ta nabor.',
    other: 'Prikazanih je {shown} najnovejših od {count} komentarjev. Razvrščanje velja za ta nabor.',
  },
};

export default comments;
