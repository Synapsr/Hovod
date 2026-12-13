import type { Messages } from '../../types.js';

const comments: Messages<'comments'> = {
  title: 'Kommentit',
  count: {
    one: '{count} kommentti',
    other: '{count} kommenttia',
  },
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
  markers: {
    one: '{count} kommentti tässä',
    other: '{count} kommenttia tässä',
  },
  subset: {
    one: 'Näytetään {shown} uusinta kommenttia (yhteensä {count}). Lajittelu koskee näitä.',
    other: 'Näytetään {shown} uusinta kommenttia (yhteensä {count}). Lajittelu koskee näitä.',
  },
};

export default comments;
