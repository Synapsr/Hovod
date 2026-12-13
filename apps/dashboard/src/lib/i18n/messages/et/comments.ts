import type { Messages } from '../../types.js';

const comments: Messages<'comments'> = {
  title: 'Kommentaarid',
  count: {
    one: '{count} kommentaar',
    other: '{count} kommentaari',
  },
  sort: 'Sordi kommentaare',
  sortNewest: 'Uuemad enne',
  sortOldest: 'Vanemad enne',
  sortTimeline: 'Video ajajoone järgi',
  placeholder: 'Lisa kommentaar…',
  send: 'Saada kommentaar',
  attachTime: 'Lisa ajamärge {time}',
  detachTime: 'Eemalda ajamärge {time}',
  seekTo: 'Esita alates {time}',
  commentingAs: 'Kommenteerid nimega {name}',
  changeIdentity: 'Muuda',
  empty: 'Kommentaare veel pole',
  emptyHint: 'Alusta vestlust. Kommentaaris saad viidata kindlale hetkele videos.',
  loadFailed: 'Kommentaare ei saanud laadida',
  sendFailed: 'Kommentaari ei saadetud. Tekst on alles.',
  sent: 'Kommentaar avaldatud',
  shortcutHint: 'Saatmiseks vajuta Ctrl + Enter',
  name: 'Nimi',
  email: 'E-post',
  invalidEmail: 'Sisesta kehtiv e-posti aadress.',
  markers: {
    one: 'Siin on {count} kommentaar',
    other: 'Siin on {count} kommentaari',
  },
  subset: {
    one: 'Kuvatud on uusimad {shown} kommentaari (kokku {count}). Sortimine kehtib ainult nende kohta.',
    other: 'Kuvatud on uusimad {shown} kommentaari (kokku {count}). Sortimine kehtib ainult nende kohta.',
  },
};

export default comments;
