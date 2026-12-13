import type { Messages } from '../../types.js';

const comments: Messages<'comments'> = {
  title: 'Komentarai',
  count: {
    one: '{count} komentaras',
    few: '{count} komentarai',
    other: '{count} komentarų',
  },
  sort: 'Rikiuoti komentarus',
  sortNewest: 'Pirma naujausi',
  sortOldest: 'Pirma seniausi',
  sortTimeline: 'Pagal laiką vaizdo įraše',
  placeholder: 'Pridėti komentarą…',
  send: 'Siųsti komentarą',
  attachTime: 'Pridėti laiko žymą {time}',
  detachTime: 'Pašalinti laiko žymą {time}',
  seekTo: 'Leisti nuo {time}',
  commentingAs: 'Komentuojate kaip {name}',
  changeIdentity: 'Keisti',
  empty: 'Komentarų dar nėra',
  emptyHint: 'Pradėkite pokalbį. Komentare galite nurodyti konkrečią vaizdo įrašo vietą.',
  loadFailed: 'Nepavyko įkelti komentarų',
  sendFailed: 'Komentaras neišsiųstas. Tekstas liko čia.',
  sent: 'Komentaras paskelbtas',
  shortcutHint: 'Siųsti paspaudus Ctrl + Enter',
  name: 'Vardas',
  email: 'El. paštas',
  invalidEmail: 'Įveskite galiojantį el. pašto adresą.',
  markers: {
    one: 'Čia yra {count} komentaras',
    few: 'Čia yra {count} komentarai',
    other: 'Čia yra {count} komentarų',
  },
  subset: {
    one: 'Rodomi tik naujausi komentarai ({shown} iš {count}). Rikiuojami tik jie.',
    few: 'Rodomi tik naujausi komentarai ({shown} iš {count}). Rikiuojami tik jie.',
    other: 'Rodomi tik naujausi komentarai ({shown} iš {count}). Rikiuojami tik jie.',
  },
};

export default comments;
