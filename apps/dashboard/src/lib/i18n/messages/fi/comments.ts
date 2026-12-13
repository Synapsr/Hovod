import type { Messages } from '../../types.js';

const comments: Messages<'comments'> = {
  title: 'Kommentit',
  count_one: '{count} kommentti',
  count_other: '{count} kommenttia',
  sort: 'Lajittele kommentit',
  sortNewest: 'Uusimmat ensin',
  sortOldest: 'Vanhimmat ensin',
  sortTimeline: 'Videon ajan mukaan',
  placeholder: 'Kirjoita kommentti…',
  send: 'Lähetä kommentti',
  attachTime: 'Liitä aikakohta {time}',
  detachTime: 'Poista aikakohta {time}',
  seekTo: 'Toista kohdasta {time}',
  commentingAs: 'Kommentoit nimellä {name}',
  changeIdentity: 'Vaihda',
  empty: 'Ei vielä kommentteja',
  emptyHint: 'Aloita keskustelu. Kommenttisi voi viitata videon tiettyyn kohtaan.',
  loadFailed: 'Kommentteja ei voitu ladata',
  sendFailed: 'Kommenttiasi ei lähetetty. Tekstisi on tallessa.',
  sent: 'Kommentti julkaistu',
  shortcutHint: 'Lähetä painamalla Ctrl + Enter',
  name: 'Nimi',
  email: 'Sähköposti',
  invalidEmail: 'Anna kelvollinen sähköpostiosoite.',
  markers_one: '{count} kommentti tässä',
  markers_other: '{count} kommenttia tässä',
  subset: 'Näytetään {shown} uusinta kommenttia (yhteensä {total}). Lajittelu koskee näitä.',
};

export default comments;
