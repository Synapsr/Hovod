import type { Messages } from '../../types.js';

const comments: Messages<'comments'> = {
  title: 'Comentarii',
  count: {
    one: '{count} comentariu',
    few: '{count} comentarii',
    other: '{count} de comentarii',
  },
  sort: 'Sortează comentariile',
  sortNewest: 'Cele mai noi',
  sortOldest: 'Cele mai vechi',
  sortTimeline: 'După timpul video',
  placeholder: 'Adăugați un comentariu…',
  send: 'Trimite comentariul',
  attachTime: 'Atașează momentul {time}',
  detachTime: 'Elimină momentul {time}',
  seekTo: 'Redă de la {time}',
  commentingAs: 'Comentați ca {name}',
  changeIdentity: 'Schimbă',
  empty: 'Nu există încă comentarii',
  emptyHint: 'Începeți conversația. Comentariul dvs. poate indica un moment din videoclip.',
  loadFailed: 'Comentariile nu au putut fi încărcate',
  sendFailed: 'Comentariul dvs. nu a fost trimis. Textul a rămas aici.',
  sent: 'Comentariu publicat',
  shortcutHint: 'Ctrl + Enter pentru a trimite',
  name: 'Nume',
  email: 'E-mail',
  invalidEmail: 'Introduceți o adresă de e-mail validă.',
  markers: {
    one: '{count} comentariu aici',
    few: '{count} comentarii aici',
    other: '{count} de comentarii aici',
  },
  subset: {
    one: 'Se afișează ultimele {shown} din {count} comentariu. Sortarea se aplică acestora.',
    few: 'Se afișează ultimele {shown} din {count} comentarii. Sortarea se aplică acestora.',
    other: 'Se afișează ultimele {shown} din {count} de comentarii. Sortarea se aplică acestora.',
  },
};

export default comments;
