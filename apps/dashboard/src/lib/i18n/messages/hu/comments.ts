import type { Messages } from '../../types.js';

const comments: Messages<'comments'> = {
  title: 'Hozzászólások',
  count_one: '{count} hozzászólás',
  count_other: '{count} hozzászólás',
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
  markers_one: '{count} hozzászólás itt',
  markers_other: '{count} hozzászólás itt',
  subset: 'Összesen {total} hozzászólásból a legutóbbi {shown} látható. A rendezés ezekre vonatkozik.',
};

export default comments;
