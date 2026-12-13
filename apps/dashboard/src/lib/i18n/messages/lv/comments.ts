import type { Messages } from '../../types.js';

const comments: Messages<'comments'> = {
  title: 'Komentāri',
  count: {
    zero: '{count} komentāru',
    one: '{count} komentārs',
    other: '{count} komentāri',
  },
  sort: 'Kārtot komentārus',
  sortNewest: 'Vispirms jaunākie',
  sortOldest: 'Vispirms vecākie',
  sortTimeline: 'Pēc laika video',
  placeholder: 'Pievienot komentāru…',
  send: 'Sūtīt komentāru',
  attachTime: 'Pievienot laika atzīmi {time}',
  detachTime: 'Noņemt laika atzīmi {time}',
  seekTo: 'Atskaņot no {time}',
  commentingAs: 'Komentējat kā {name}',
  changeIdentity: 'Mainīt',
  empty: 'Vēl nav komentāru',
  emptyHint: 'Sāciet sarunu. Komentārā varat norādīt konkrētu brīdi video.',
  loadFailed: 'Neizdevās ielādēt komentārus',
  sendFailed: 'Komentārs netika nosūtīts. Teksts ir saglabāts šeit.',
  sent: 'Komentārs publicēts',
  shortcutHint: 'Ctrl + Enter, lai nosūtītu',
  name: 'Vārds',
  email: 'E-pasts',
  invalidEmail: 'Ievadiet derīgu e-pasta adresi.',
  markers: {
    zero: 'Šeit ir {count} komentāru',
    one: 'Šeit ir {count} komentārs',
    other: 'Šeit ir {count} komentāri',
  },
  subset: {
    zero: 'Tiek rādīti jaunākie komentāri ({shown} no {count}). Kārtošana attiecas tikai uz tiem.',
    one: 'Tiek rādīti jaunākie komentāri ({shown} no {count}). Kārtošana attiecas tikai uz tiem.',
    other: 'Tiek rādīti jaunākie komentāri ({shown} no {count}). Kārtošana attiecas tikai uz tiem.',
  },
};

export default comments;
