import type { Messages } from '../../types.js';

const comments: Messages<'comments'> = {
  title: 'Hozzászólások',
  count: {
    one: '{count} hozzászólás',
    other: '{count} hozzászólás',
  },
  sort: 'Hozzászólások rendezése',
  sortNewest: 'Legújabb elöl',
  sortOldest: 'Legrégebbi elöl',
  sortTimeline: 'A videó időrendje szerint',
  placeholder: 'Hozzászólás írása…',
  send: 'Hozzászólás elküldése',
  attachTime: 'Időpont csatolása: {time}',
  detachTime: 'Időpont eltávolítása: {time}',
  seekTo: 'Lejátszás innen: {time}',
  commentingAs: 'Hozzászólás ezen a néven: {name}',
  changeIdentity: 'Módosítás',
  empty: 'Még nincs hozzászólás',
  emptyHint: 'Indítsa el a beszélgetést. Hozzászólásában a videó egy adott pontjára is hivatkozhat.',
  loadFailed: 'Nem sikerült betölteni a hozzászólásokat',
  sendFailed: 'Nem sikerült elküldeni a hozzászólást. A szöveg megmaradt.',
  sent: 'Hozzászólás közzétéve',
  shortcutHint: 'Küldés: Ctrl + Enter',
  name: 'Név',
  email: 'E-mail-cím',
  invalidEmail: 'Adjon meg érvényes e-mail-címet.',
  markers: {
    one: '{count} hozzászólás itt',
    other: '{count} hozzászólás itt',
  },
  subset: {
    one: 'Összesen {count} hozzászólásból a legutóbbi {shown} látható. A rendezés ezekre vonatkozik.',
    other: 'Összesen {count} hozzászólásból a legutóbbi {shown} látható. A rendezés ezekre vonatkozik.',
  },
};

export default comments;
