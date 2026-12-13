import type { Messages } from '../../types.js';

const comments: Messages<'comments'> = {
  title: 'Kommentarer',
  count_one: '{count} kommentar',
  count_other: '{count} kommentarer',
  sort: 'Sortera kommentarer',
  sortNewest: 'Nyaste först',
  sortOldest: 'Äldsta först',
  sortTimeline: 'Efter tid i videon',
  placeholder: 'Skriv en kommentar…',
  send: 'Skicka kommentar',
  attachTime: 'Bifoga tiden {time}',
  detachTime: 'Ta bort tiden {time}',
  seekTo: 'Spela från {time}',
  commentingAs: 'Du kommenterar som {name}',
  changeIdentity: 'Ändra',
  empty: 'Inga kommentarer ännu',
  emptyHint: 'Starta samtalet. Din kommentar kan peka på ett ögonblick i videon.',
  loadFailed: 'Det gick inte att läsa in kommentarerna',
  sendFailed: 'Din kommentar skickades inte. Texten finns kvar.',
  sent: 'Kommentaren har publicerats',
  shortcutHint: 'Ctrl + Enter för att skicka',
  name: 'Namn',
  email: 'E-post',
  invalidEmail: 'Ange en giltig e-postadress.',
  markers_one: '{count} kommentar här',
  markers_other: '{count} kommentarer här',
  subset: 'Visar de senaste {shown} av {total} kommentarer. Sorteringen gäller dessa.',
};

export default comments;
