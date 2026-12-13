import type { Messages } from '../../types.js';

const comments: Messages<'comments'> = {
  title: 'Kommentarer',
  count_one: '{count} kommentar',
  count_other: '{count} kommentarer',
  sort: 'Sortér kommentarer',
  sortNewest: 'Nyeste først',
  sortOldest: 'Ældste først',
  sortTimeline: 'Efter tid i videoen',
  placeholder: 'Skriv en kommentar…',
  send: 'Send kommentar',
  attachTime: 'Tilføj tidspunktet {time}',
  detachTime: 'Fjern tidspunktet {time}',
  seekTo: 'Afspil fra {time}',
  commentingAs: 'Kommenterer som {name}',
  changeIdentity: 'Skift',
  empty: 'Ingen kommentarer endnu',
  emptyHint: 'Start samtalen. Din kommentar kan henvise til et tidspunkt i videoen.',
  loadFailed: 'Kommentarerne kunne ikke indlæses',
  sendFailed: 'Din kommentar blev ikke sendt. Din tekst er bevaret.',
  sent: 'Kommentaren er slået op',
  shortcutHint: 'Ctrl + Enter for at sende',
  name: 'Navn',
  email: 'E-mail',
  invalidEmail: 'Angiv en gyldig e-mailadresse.',
  markers_one: '{count} kommentar her',
  markers_other: '{count} kommentarer her',
  subset: 'Viser de seneste {shown} af {total} kommentarer. Sorteringen gælder disse.',
};

export default comments;
