import type { Messages } from '../../types.js';

const comments: Messages<'comments'> = {
  title: 'Kommentare',
  count_one: '{count} Kommentar',
  count_other: '{count} Kommentare',
  sort: 'Kommentare sortieren',
  sortNewest: 'Neueste zuerst',
  sortOldest: 'Älteste zuerst',
  sortTimeline: 'Nach Videozeit',
  placeholder: 'Kommentar hinzufügen…',
  send: 'Kommentar senden',
  attachTime: 'Zeitpunkt {time} anhängen',
  detachTime: 'Zeitpunkt {time} entfernen',
  seekTo: 'Ab {time} abspielen',
  commentingAs: 'Sie kommentieren als {name}',
  changeIdentity: 'Ändern',
  empty: 'Noch keine Kommentare',
  emptyHint: 'Starten Sie die Unterhaltung. Ihr Kommentar kann auf eine Stelle im Video verweisen.',
  loadFailed: 'Kommentare konnten nicht geladen werden',
  sendFailed: 'Ihr Kommentar wurde nicht gesendet. Ihr Text ist noch da.',
  sent: 'Kommentar veröffentlicht',
  shortcutHint: 'Strg + Eingabe zum Senden',
  name: 'Name',
  email: 'E-Mail',
  invalidEmail: 'Geben Sie eine gültige E-Mail-Adresse ein.',
  markers_one: '{count} Kommentar an dieser Stelle',
  markers_other: '{count} Kommentare an dieser Stelle',
  subset: 'Die neuesten {shown} von {total} Kommentaren werden angezeigt. Die Sortierung gilt für diese.',
};

export default comments;
