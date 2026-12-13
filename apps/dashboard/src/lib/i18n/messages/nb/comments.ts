import type { Messages } from '../../types.js';

const comments: Messages<'comments'> = {
  title: 'Kommentarer',
  count: {
    one: '{count} kommentar',
    other: '{count} kommentarer',
  },
  sort: 'Sorter kommentarer',
  sortNewest: 'Nyeste først',
  sortOldest: 'Eldste først',
  sortTimeline: 'Etter tid i videoen',
  placeholder: 'Skriv en kommentar…',
  send: 'Send kommentar',
  attachTime: 'Legg ved tidspunktet {time}',
  detachTime: 'Fjern tidspunktet {time}',
  seekTo: 'Spill av fra {time}',
  commentingAs: 'Kommenterer som {name}',
  changeIdentity: 'Endre',
  empty: 'Ingen kommentarer ennå',
  emptyHint: 'Start samtalen. Kommentaren din kan vise til et tidspunkt i videoen.',
  loadFailed: 'Kunne ikke laste inn kommentarene',
  sendFailed: 'Kommentaren din ble ikke sendt. Teksten er tatt vare på.',
  sent: 'Kommentaren er publisert',
  shortcutHint: 'Ctrl + Enter for å sende',
  name: 'Navn',
  email: 'E-post',
  invalidEmail: 'Skriv inn en gyldig e-postadresse.',
  markers: {
    one: '{count} kommentar her',
    other: '{count} kommentarer her',
  },
  subset: {
    one: 'Viser de siste {shown} av {count} kommentarer. Sorteringen gjelder disse.',
    other: 'Viser de siste {shown} av {count} kommentarer. Sorteringen gjelder disse.',
  },
};

export default comments;
